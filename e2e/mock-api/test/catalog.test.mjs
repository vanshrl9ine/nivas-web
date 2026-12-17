// §3.1 places, §3.2 listing identity and SEO detail, §3.3 sitemap feed, and
// the seller listing CRUD and reports, as the mock serves them.
import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { LISTING_FIXTURES } from "../data/listings.mjs";
import { REF_PATTERN, SLUG_PATTERN, listingSlug } from "../lib/util.mjs";
import { startTestMock } from "./helpers.mjs";

const mock = startTestMock();
beforeEach(() => mock.reset());

describe("conventions (§3.0.1)", () => {
  it("every response carries X-Robots-Tag: noindex, errors are problem+json with a code", async () => {
    const r = await mock.api("/api/v1/nope");
    assert.equal(r.status, 404);
    assert.equal(r.headers.get("x-robots-tag"), "noindex");
    assert.match(r.headers.get("content-type"), /application\/problem\+json/);
    assert.equal(r.json.code, "not_found");
    for (const key of ["type", "title", "status", "detail", "code", "timestamp"]) assert.ok(key in r.json, key);
  });

  it("answers CORS preflights for the browser client", async () => {
    const res = await fetch(`${mock.url}/api/v1/auth/me`, { method: "OPTIONS", headers: { Origin: "http://localhost:3110", "Access-Control-Request-Method": "GET" } });
    assert.equal(res.status, 204);
    assert.equal(res.headers.get("access-control-allow-origin"), "http://localhost:3110");
    assert.match(res.headers.get("access-control-allow-headers"), /Authorization/);
  });

  it("every fixture has a valid ref and the computed slug", () => {
    for (const l of LISTING_FIXTURES) {
      assert.match(l.ref, REF_PATTERN, l.ref);
      assert.match(l.slug, SLUG_PATTERN, l.slug);
      assert.equal(l.slug, listingSlug(l));
      assert.ok(l.slug.length <= 80);
    }
  });
});

describe("places (§3.1)", () => {
  it("lists active cities by name with cache headers and a weak ETag honoured with 304", async () => {
    const r = await mock.api("/api/v1/places/cities");
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.map((c) => c.slug), ["bengaluru", "chennai", "delhi", "gurugram", "hyderabad", "jaipur", "mumbai", "noida", "pune"]);
    assert.deepEqual(r.json[0].pincodePrefixes, ["560", "561", "562"]);
    assert.equal(r.headers.get("cache-control"), "public, max-age=3600");
    const etag = r.headers.get("etag");
    assert.match(etag, /^W\/"places-v\d+"$/);
    const again = await mock.api("/api/v1/places/cities", { headers: { "If-None-Match": etag } });
    assert.equal(again.status, 304);
    assert.equal(again.text, "");
  });

  it("resolves OK, aliases and renamed localities (MOVED), and refuses unknown places", async () => {
    const okCity = await mock.api("/api/v1/places/resolve?city=Bengaluru&locality=KORAMANGALA");
    assert.equal(okCity.json.state, "OK");
    assert.equal(okCity.json.city.slug, "bengaluru");
    assert.deepEqual(okCity.json.locality, { slug: "bengaluru-koramangala", urlSlug: "koramangala", name: "Koramangala", latitude: 12.935, longitude: 77.625 });
    assert.equal((await mock.api("/api/v1/places/resolve?city=pune")).json.locality, null);
    assert.deepEqual((await mock.api("/api/v1/places/resolve?city=bangalore")).json, { state: "MOVED", city: { slug: "bengaluru" }, locality: null });
    assert.deepEqual((await mock.api("/api/v1/places/resolve?city=gurgaon&locality=dlf-phase-3")).json,
      { state: "MOVED", city: { slug: "gurugram" }, locality: { urlSlug: "dlf-phase-3" } });
    assert.deepEqual((await mock.api("/api/v1/places/resolve?city=bengaluru&locality=koramangala-6th-block")).json,
      { state: "MOVED", city: { slug: "bengaluru" }, locality: { urlSlug: "koramangala" } });
    assert.equal((await mock.api("/api/v1/places/resolve?city=atlantis")).json.code, "place_not_found");
    assert.equal((await mock.api("/api/v1/places/resolve?city=kochi")).status, 404, "inactive city");
    assert.equal((await mock.api("/api/v1/places/resolve?city=bengaluru&locality=nowhere")).status, 404);
    assert.equal((await mock.api("/api/v1/places/resolve?city=bad%20city")).json.code, "invalid_parameter");
    assert.equal((await mock.api("/api/v1/places/resolve")).status, 400);
  });

  it("keeps the old locality endpoints for the current web", async () => {
    assert.ok((await mock.api("/api/v1/localities/cities")).json.includes("Bengaluru"));
    const list = (await mock.api("/api/v1/localities?city=Bengaluru")).json;
    assert.ok(list.some((l) => l.slug === "bengaluru-hsr-layout" && l.urlSlug === "hsr-layout"));
    const suggest = (await mock.api("/api/v1/localities/suggest?city=bengaluru&q=kor")).json;
    assert.deepEqual(Object.keys(suggest[0]).sort(), ["city", "id", "latitude", "longitude", "name", "slug", "state", "urlSlug"]);
  });
});

describe("SEO listing detail (§3.2)", () => {
  it("serves the §3.2 example field for field, without personal data", async () => {
    const r = await mock.api("/api/v1/seo/listings/k7m2x9qa");
    assert.equal(r.status, 200);
    const d = r.json;
    assert.equal(d.id, "19574e64-c30e-413e-8464-0b9e785fc5af");
    assert.equal(d.slug, "3-bhk-independent-house-for-sale-in-koramangala-bengaluru");
    assert.equal(d.price, 15400000);
    assert.equal(d.pricePerSqft, 11719.94);
    assert.deepEqual(d.city, { slug: "bengaluru", name: "Bengaluru", state: "Karnataka" });
    assert.deepEqual(d.locality, { slug: "bengaluru-koramangala", urlSlug: "koramangala", name: "Koramangala" });
    assert.equal(d.addressVisibility, "PRIVATE");
    assert.equal(d.addressLine, null);
    assert.equal(d.latitude, 12.94);
    assert.equal(d.longitude, 77.63);
    assert.deepEqual(d.seller, { displayName: "Priya S.", type: "OWNER", phoneVerified: true, agencyName: null, reraNumber: null, reraState: null });
    assert.equal(d.contactPreference, "PHONE_AND_ENQUIRY");
    assert.match(d.images[0].url, /^http:\/\/localhost:\d+\/__img\/k7m2x9qa\/1\.jpg$/);
    assert.match(d.images[0].og, /og\.jpg$/);
    const text = JSON.stringify(d);
    assert.doesNotMatch(text, /\+91|@nivas|"owner"|"viewCount"|"phone"|"email"/);
  });

  it("sets ETag, Last-Modified and the public cache header, and answers 304", async () => {
    const r = await mock.api("/api/v1/seo/listings/k7m2x9qa");
    assert.equal(r.headers.get("etag"), 'W/"k7m2x9qa-v3-p12-s1"');
    assert.equal(r.headers.get("last-modified"), "Wed, 16 Dec 2026 14:06:43 GMT");
    assert.equal(r.headers.get("cache-control"), "public, max-age=60, s-maxage=300, stale-while-revalidate=600");
    assert.equal((await mock.api("/api/v1/seo/listings/k7m2x9qa", { headers: { "If-None-Match": 'W/"k7m2x9qa-v3-p12-s1"' } })).status, 304);
  });

  it("shows the address and agency fields only where the contract allows", async () => {
    const agent = (await mock.api("/api/v1/seo/listings/b1r2k0a3")).json;
    assert.equal(agent.addressVisibility, "PUBLIC");
    assert.equal(agent.addressLine, "188, 5th Cross, Koramangala 4th Block");
    assert.equal(String(agent.latitude).split(".")[1].length <= 3, true);
    assert.equal(agent.seller.type, "AGENT");
    assert.equal(agent.seller.agencyName, "Mehta Homes");
    assert.ok(agent.seller.reraNumber);
    const enquiryOnly = (await mock.api("/api/v1/seo/listings/b1r2k0a6")).json;
    assert.equal(enquiryOnly.contactPreference, "ENQUIRY_ONLY");
    assert.ok(agent.images.every((image) => !("og" in image)), "og only for uploaded media");
    const script = (await mock.api("/api/v1/seo/listings/b1r2k0a2")).json;
    assert.match(script.title, /<\/script><script>/);
  });

  it("seo=leak-address@ref slips that private listing's address and exact pin through, and only that one", async () => {
    await mock.api("/__listings/k7m2x9qa", { method: "PATCH", body: { addressLine: "7, Leak Test Lane" } });
    await mock.scenario({ seo: "leak-address@k7m2x9qa" });
    try {
      const leaked = (await mock.api("/api/v1/seo/listings/k7m2x9qa")).json;
      assert.equal(leaked.addressVisibility, "PRIVATE");
      assert.equal(leaked.addressLine, "7, Leak Test Lane");
      assert.ok(String(leaked.latitude).split(".")[1].length > 2, "the exact latitude");
      assert.equal((await mock.api("/api/v1/seo/listings/b1r2k0a1")).json.addressLine, null);
    } finally {
      await mock.scenario({ seo: null });
    }
    assert.equal((await mock.api("/api/v1/seo/listings/k7m2x9qa")).json.addressLine, null);
  });

  it("answers 410 with GoneInfo for once-published closed listings, 404 for the rest, 400 for a bad ref", async () => {
    for (const [ref, status] of [["g0ne0001", "RENTED"], ["g0ne0002", "SOLD"], ["g0ne0003", "EXPIRED"], ["g0ne0004", "ARCHIVED"]]) {
      const r = await mock.api(`/api/v1/seo/listings/${ref}`);
      assert.equal(r.status, 410, ref);
      assert.equal(r.headers.get("cache-control"), "public, max-age=300");
      assert.deepEqual(Object.keys(r.json).sort(), ["bedrooms", "citySlug", "closedAt", "code", "listingType", "localityUrlSlug", "propertyType", "ref", "slug", "status"]);
      assert.equal(r.json.code, "listing_gone");
      assert.equal(r.json.status, status);
    }
    for (const ref of ["dr4ft001", "pend0001", "zzzzzzzz"]) assert.equal((await mock.api(`/api/v1/seo/listings/${ref}`)).json.code, "listing_not_found", ref);
    assert.equal((await mock.api("/api/v1/seo/listings/k7m2x9qi")).json.code, "invalid_parameter");
  });

  it("resolves by ref or id: LIVE, GONE with status, 404, 400", async () => {
    const live = await mock.api("/api/v1/seo/listings/resolve?ref=k7m2x9qa");
    assert.deepEqual(live.json, { state: "LIVE", id: "19574e64-c30e-413e-8464-0b9e785fc5af", ref: "k7m2x9qa",
      slug: "3-bhk-independent-house-for-sale-in-koramangala-bengaluru", citySlug: "bengaluru", localityUrlSlug: "koramangala",
      listingType: "SALE", propertyType: "INDEPENDENT_HOUSE", bedrooms: 3 });
    assert.equal(live.headers.get("cache-control"), "public, max-age=60");
    assert.equal((await mock.api("/api/v1/seo/listings/resolve?id=19574e64-c30e-413e-8464-0b9e785fc5af")).json.ref, "k7m2x9qa");
    const gone = (await mock.api("/api/v1/seo/listings/resolve?ref=g0ne0001")).json;
    assert.equal(gone.state, "GONE");
    assert.equal(gone.status, "RENTED");
    assert.ok(gone.closedAt);
    assert.equal((await mock.api("/api/v1/seo/listings/resolve?ref=dr4ft001")).status, 404);
    assert.equal((await mock.api("/api/v1/seo/listings/resolve?ref=BAD")).status, 400);
    assert.equal((await mock.api("/api/v1/seo/listings/resolve")).status, 400);
  });
});

describe("public detail, beacon, viewer, similar (§3.2, §3.4)", () => {
  it("the public detail has seller and ref but no owner, and 404s when not ACTIVE", async () => {
    const r = await mock.api("/api/v1/properties/19574e64-c30e-413e-8464-0b9e785fc5af");
    assert.equal(r.status, 200);
    assert.equal(r.json.owner, undefined);
    assert.equal(r.json.ref, "k7m2x9qa");
    assert.equal(r.json.seller.type, "OWNER");
    assert.equal(r.headers.get("cache-control"), "public, max-age=60");
    assert.equal((await mock.api("/api/v1/properties/g0ne0001")).status, 404);
  });

  it("legacyWeb=on adds the owner id and display name for the pre-round-2 web, never contact details", async () => {
    await mock.scenario({ legacyWeb: "on" });
    const { owner } = (await mock.api("/api/v1/properties/k7m2x9qa")).json;
    assert.deepEqual(Object.keys(owner).sort(), ["email", "fullName", "id", "phone"]);
    assert.equal(owner.fullName, "Priya S.");
    assert.equal(owner.phone, null);
    assert.equal(owner.email, null);
  });

  it("counts a view once per viewer, never for bots or the owner, and records it", async () => {
    const before = (await mock.api("/api/v1/properties/k7m2x9qa")).json.viewCount;
    const viewer = { "X-Viewer-Id": "4f0b2a51-1c1e-4c39-9d4e-5b8b0e9c2d11" };
    assert.equal((await mock.api("/api/v1/properties/k7m2x9qa/views", { method: "POST", headers: viewer })).status, 204);
    assert.equal((await mock.api("/api/v1/properties/k7m2x9qa/views", { method: "POST", headers: viewer })).status, 204);
    assert.equal((await mock.api("/api/v1/properties/k7m2x9qa/views", { method: "POST", headers: { "User-Agent": "Googlebot/2.1" } })).status, 204);
    assert.equal((await mock.api("/api/v1/properties/k7m2x9qa/views", { method: "POST", as: "owner" })).status, 204);
    assert.equal((await mock.api("/api/v1/properties/k7m2x9qa")).json.viewCount, before + 1);
    assert.deepEqual((await mock.recorded("view")).map((v) => v.reason), [null, "duplicate", "bot", "own_listing"]);
    assert.equal((await mock.api("/api/v1/properties/g0ne0001/views", { method: "POST" })).status, 404);
  });

  it("tells a signed-in viewer whether the listing is theirs", async () => {
    assert.equal((await mock.api("/api/v1/properties/k7m2x9qa/viewer")).status, 401);
    assert.deepEqual((await mock.api("/api/v1/properties/k7m2x9qa/viewer", { as: "owner" })).json, { own: true });
    assert.deepEqual((await mock.api("/api/v1/properties/k7m2x9qa/viewer", { as: "seeker" })).json, { own: false });
  });

  it("similar homes: same city and listing type, never itself, size capped at 12", async () => {
    const r = await mock.api("/api/v1/properties/b1r2k0a1/similar?size=8");
    assert.equal(r.status, 200);
    assert.ok(r.json.length >= 2 && r.json.length <= 8);
    for (const s of r.json) {
      assert.equal(s.citySlug, "bengaluru");
      assert.equal(s.listingType, "RENT");
      assert.notEqual(s.ref, "b1r2k0a1");
    }
    assert.equal(r.headers.get("cache-control"), "public, max-age=300");
    assert.deepEqual((await mock.api("/api/v1/properties/g0ne0001/similar")).json, []);
    // DEC-60: above 12 is capped (200, at most 12); below 1 or not a number is 400.
    for (const size of [13, 50]) {
      const capped = await mock.api(`/api/v1/properties/h2gcb001/similar?size=${size}`);
      assert.equal(capped.status, 200);
      assert.equal(capped.json.length, 12, `size=${size} gives 12 of Hyderabad's comparables`);
    }
    for (const size of [0, -1, "abc", 2.5]) {
      const bad = await mock.api(`/api/v1/properties/b1r2k0a1/similar?size=${size}`);
      assert.equal(bad.status, 400, `size=${size}`);
      assert.equal(bad.json.code, "invalid_parameter");
    }
  });
});

describe("seller listings (§3.2 create/update, BE1-10)", () => {
  const valid = {
    title: "Airy 2 BHK near the lake", description: "Two bedrooms, two bathrooms, east facing, close to the park.",
    listingType: "RENT", propertyType: "APARTMENT", price: 45000, priceNegotiable: false, bedrooms: 2, city: "Bengaluru", state: "Karnataka",
    localityId: null, localitySlug: "bengaluru-hsr-layout", pincode: "560102", images: [{ url: "https://images.unsplash.com/photo-1.jpg" }],
  };

  it("creates a live listing with a ref and computed slug; owners only", async () => {
    assert.equal((await mock.api("/api/v1/properties", { method: "POST", body: valid })).status, 401);
    assert.equal((await mock.api("/api/v1/properties", { method: "POST", body: valid, as: "seeker" })).status, 403);
    const r = await mock.api("/api/v1/properties", { method: "POST", body: valid, as: "owner" });
    assert.equal(r.status, 201);
    assert.match(r.json.ref, REF_PATTERN);
    assert.equal(r.json.slug, "2-bhk-apartment-for-rent-in-hsr-layout-bengaluru");
    assert.equal(r.json.addressVisibility, "PRIVATE");
    assert.equal((await mock.api(`/api/v1/seo/listings/${r.json.ref}`)).status, 200);
    const mine = (await mock.api("/api/v1/properties/mine?size=100", { as: "owner" })).json;
    assert.equal(mine.content[0].ref, r.json.ref, "newest change first");
    assert.equal((await mock.api("/api/v1/properties/mine?size=101", { as: "owner" })).status, 400);
  });

  it("returns the §3.2 field error codes", async () => {
    const codes = async (body) => (await mock.api("/api/v1/properties", { method: "POST", body: { ...valid, ...body }, as: "owner" })).json.errors.map((e) => e.code);
    assert.deepEqual(await codes({ city: "Atlantis" }), ["unknown_city"]);
    assert.deepEqual(await codes({ pincode: "400050" }), ["pincode_city_mismatch"]);
    assert.deepEqual(await codes({ description: "Call me on 98765 43210" }), ["contact_details_in_text"]);
    assert.deepEqual(await codes({ images: [{ url: "https://evil.example/x.jpg" }] }), ["image_host_not_allowed"]);
    assert.ok((await codes({ images: Array.from({ length: 21 }, () => ({ url: "https://images.unsplash.com/a.jpg" })) })).includes("too_many_images"));
    assert.deepEqual(await codes({ images: [{ mediaId: "00000000-0000-4000-8000-000000000000" }] }), ["media_not_owned"]);
    assert.deepEqual(await codes({ listingType: "SALE", possessionStatus: "UNDER_CONSTRUCTION", price: 9000000 }), ["project_rera_required"]);
  });

  it("warns about an outlier price, then publishes once confirmed", async () => {
    const body = { ...valid, localitySlug: "bengaluru-koramangala", pincode: "560034", price: 400000 };
    const warned = await mock.api("/api/v1/properties", { method: "POST", body, as: "owner" });
    assert.equal(warned.status, 422);
    assert.equal(warned.json.code, "publish_warning");
    assert.equal(warned.json.warnings[0].code, "PRICE_OUTLIER");
    assert.ok(warned.json.warnings[0].median > 0);
    assert.equal((await mock.api("/api/v1/properties", { method: "POST", body: { ...body, confirmWarnings: ["PRICE_OUTLIER"] }, as: "owner" })).status, 201);
  });

  it("closing a listing makes it 410 and releases its placements", async () => {
    const r = await mock.api("/api/v1/properties/b1r2k0a1/status", { method: "PATCH", body: { status: "RENTED", reason: "RENTED_HERE" }, as: "owner" });
    assert.equal(r.status, 200);
    assert.equal((await mock.api("/api/v1/seo/listings/b1r2k0a1")).status, 410);
    assert.ok(mock.state.placements.filter((p) => p.listingRef === "b1r2k0a1").every((p) => p.status === "RELEASED"));
    assert.equal((await mock.api("/api/v1/properties/b1r2k0a1/status", { method: "PATCH", body: { status: "SOLD" }, as: "owner2" })).status, 403, "someone else's listing is 403 forbidden, as PropertyService.requireCanManage answers");
  });
});

describe("reports (§3.13, DEC-15, T-19)", () => {
  const reporter = "7f1d1d5e-3b8a-4b47-9f0a-6c2b1f7e8a90";
  it("accepts a report, refuses a repeat from the same reporter id, validates the reason", async () => {
    const send = (body, as) => mock.api("/api/v1/properties/b1r2k0a1/reports", { method: "POST", body, as });
    assert.equal((await send({ reason: "WRONG_PRICE", reporterId: reporter })).status, 202);
    assert.equal((await send({ reason: "OTHER", reporterId: reporter })).json.code, "already_reported");
    assert.equal((await send({ reason: "NOPE" })).json.code, "validation_failed");
    assert.equal((await send({ reason: "OTHER", details: "x".repeat(501) })).status, 400);
    assert.equal((await mock.api("/api/v1/properties/g0ne0001/reports", { method: "POST", body: { reason: "OTHER" } })).status, 404);
  });

  it("auto-hides only after three signed-in reporters with verified phones", async () => {
    const send = (as) => mock.api("/api/v1/properties/b1r3h5r1/reports", { method: "POST", body: { reason: "FRAUD_ADVANCE_PAYMENT" }, as });
    await send(undefined);
    await send("seeker-unverified");
    await send("seeker");
    await send("owner2");
    assert.equal((await mock.api("/api/v1/seo/listings/b1r3h5r1")).status, 200, "two verified reporters are not enough");
    await send("agent");
    assert.equal((await mock.api("/api/v1/seo/listings/b1r3h5r1")).status, 404);
  });
});

describe("sitemap feed (§3.3) and buckets (§3.4)", () => {
  it("lists shards and their items; unknown shards 404", async () => {
    const index = (await mock.api("/api/v1/seo/sitemap/listings")).json;
    assert.equal(index.shardSize, 10000);
    assert.equal(index.shards.length, 1);
    const shard = await mock.api("/api/v1/seo/sitemap/listings/0");
    assert.equal(shard.headers.get("cache-control"), "public, max-age=900");
    assert.equal(shard.json.items.length, index.shards[0].count);
    assert.ok(shard.json.items.every((i) => REF_PATTERN.test(i.ref) && i.images.length <= 5));
    assert.ok(!shard.json.items.some((i) => ["g0ne0001", "dr4ft001", "pend0001"].includes(i.ref)), "only ACTIVE listings");
    assert.equal((await mock.api("/api/v1/seo/sitemap/listings/7")).json.code, "shard_not_found");
  });

  it("small-shards splits the feed", async () => {
    await mock.scenario({ sitemap: "small-shards" });
    const index = (await mock.api("/api/v1/seo/sitemap/listings")).json;
    assert.equal(index.shardSize, 10);
    assert.ok(index.shards.length >= 4);
    let total = 0;
    for (const s of index.shards) total += (await mock.api(`/api/v1/seo/sitemap/listings/${s.shard}`)).json.items.length;
    assert.equal(total, index.shards.reduce((n, s) => n + s.count, 0));
  });

  it("buckets put each live listing in exactly one bucket (null locality = no locality), with sellerType and commercial types", async () => {
    const all = (await mock.api("/api/v1/seo/sitemap/buckets")).json;
    assert.equal(all.after, null);
    assert.ok(all.buckets.some((b) => b.propertyType === "OFFICE" && b.citySlug === "pune" && b.count >= 1));
    // §3.4: a city's buckets add up to its live listings, as GET /search counts them (fe1-to-qa2 wave 1).
    const cities = (await mock.api("/api/v1/places/cities")).json;
    for (const city of cities.filter((c) => c.active !== false)) {
      const inBuckets = all.buckets.filter((b) => b.citySlug === city.slug).reduce((n, b) => n + b.count, 0);
      const live = (await mock.api(`/api/v1/search?city=${city.slug}&size=1`)).json.results.totalElements;
      assert.equal(inBuckets, live, `${city.slug}: buckets ${inBuckets}, search ${live}`);
    }
    // The null-locality rows hold only listings without a locality: in the fixtures, one Bengaluru rental.
    const nullRows = all.buckets.filter((b) => b.localitySlug === null);
    assert.ok(nullRows.every((b) => b.localityUrlSlug === null));
    const fixtures = (await mock.api("/__fixtures")).json.listings.filter((l) => l.status === "ACTIVE" && !l.localitySlug);
    assert.equal(nullRows.reduce((n, b) => n + b.count, 0), fixtures.length);
    const kora = all.buckets.find((b) => b.listingType === "RENT" && b.propertyType === "APARTMENT" && b.bedrooms === 2 && b.sellerType === "OWNER" && b.localitySlug === "bengaluru-koramangala");
    assert.equal(kora.count, 4);
    assert.equal(kora.localityUrlSlug, "koramangala");
    await mock.scenario({ buckets: "paged" });
    let after = null;
    let seen = 0;
    do {
      const page = (await mock.api(`/api/v1/seo/sitemap/buckets${after ? `?after=${after}` : ""}`)).json;
      assert.ok(page.buckets.length <= 5);
      seen += page.buckets.length;
      after = page.after;
    } while (after);
    assert.equal(seen, all.buckets.length);
  });
});
