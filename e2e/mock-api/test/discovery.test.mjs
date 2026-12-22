// §3.4 search and home, §3.10 promoted serving, §3.12 discovery, and the
// control endpoints (scenarios, recording, canned fixtures).
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, it } from "node:test";
import { verifyToken } from "../lib/util.mjs";
import { startTestMock } from "./helpers.mjs";

const mock = startTestMock({ edgeKey: "test-edge-key" });
beforeEach(() => mock.reset());

describe("search (§3.4)", () => {
  it("filters by city slug, locality, type and BHK, with facets and price stats", async () => {
    const r = await mock.api("/api/v1/search?city=bengaluru&listingType=RENT&bedrooms=2&localitySlugs=bengaluru-koramangala");
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("cache-control"), "public, max-age=30");
    const { results } = r.json;
    assert.ok(results.totalElements >= 4);
    for (const s of results.content) {
      assert.equal(s.citySlug, "bengaluru");
      assert.equal(s.listingType, "RENT");
      assert.equal(s.bedrooms, 2);
      assert.equal(s.localitySlug, "bengaluru-koramangala");
    }
    assert.ok(r.json.priceStats.median > 0);
    assert.ok(Array.isArray(r.json.facets.localities));
  });

  it("accepts the city by name or alias, treats 4 as 4+, and repeats array params", async () => {
    const bySlug = (await mock.api("/api/v1/search?city=bengaluru&size=100")).json.results.totalElements;
    assert.equal((await mock.api("/api/v1/search?city=Bengaluru&size=100")).json.results.totalElements, bySlug);
    assert.equal((await mock.api("/api/v1/search?city=bangalore&size=100")).json.results.totalElements, bySlug);
    const big = (await mock.api("/api/v1/search?city=bengaluru&bedrooms=4&size=100")).json.results.content;
    assert.ok(big.length > 0 && big.every((s) => s.bedrooms >= 4));
    const two = (await mock.api("/api/v1/search?city=bengaluru&propertyTypes=VILLA&propertyTypes=PLOT")).json.results.content;
    assert.ok(two.length >= 2 && two.every((s) => ["VILLA", "PLOT"].includes(s.propertyType)));
  });

  it("an active city with no listings returns an empty page; a bad request is 400", async () => {
    assert.equal((await mock.api("/api/v1/search?city=jaipur")).json.results.totalElements, 0);
    assert.equal((await mock.api("/api/v1/search?minPrice=50000&maxPrice=1000")).status, 400);
    assert.equal((await mock.api("/api/v1/search?size=101")).status, 400);
    assert.equal((await mock.api("/api/v1/search?page=200&size=100")).json.code, "result_window_exceeded");
  });

  it("is private when signed in", async () => {
    assert.equal((await mock.api("/api/v1/search?city=pune", { as: "seeker" })).headers.get("cache-control"), "private, no-store");
  });
});

describe("search box suggestions", () => {
  const suggest = (query) => mock.api(`/api/v1/search/suggest?${query}`);

  it("offers localities and cities with their live homes, and phrases from live listings", async () => {
    const r = await suggest("q=KOR");
    assert.equal(r.status, 200);
    const [koramangala, ...others] = r.json.places;
    assert.deepEqual(others, []);
    const live = (await mock.api("/api/v1/search?localitySlugs=bengaluru-koramangala")).json.results.totalElements;
    assert.deepEqual(koramangala, {
      type: "LOCALITY", name: "Koramangala", city: "Bengaluru", citySlug: "bengaluru",
      localitySlug: "bengaluru-koramangala", localityUrlSlug: "koramangala", listings: live,
    });
    const texts = r.json.suggestions.map((s) => s.text);
    assert.ok(texts.includes("2 BHK in Koramangala"));
    assert.ok(texts.includes("Koramangala"), "a bare place name is a text too");
    assert.equal(new Set(texts).size, texts.length);
    assert.deepEqual(Object.keys(r.json.suggestions[0]).sort(), ["city", "propertyId", "text"]);
  });

  it("knows a city by its old name, a city without homes, and no inactive city", async () => {
    const [mumbai] = (await suggest("q=bomb")).json.places;
    assert.deepEqual([mumbai.type, mumbai.name, mumbai.localitySlug, mumbai.localityUrlSlug], ["CITY", "Mumbai", null, null]);
    assert.equal((await suggest("q=jaip")).json.places[0].listings, 0);
    assert.deepEqual((await suggest("q=kochi")).json, { suggestions: [], places: [] });
  });

  it("puts the given city (slug, name or alias) first and fills up with others, at most six places", async () => {
    const all = (await suggest("q=b")).json.places;
    assert.notEqual(all[0].city, "Bengaluru", "without a city another one leads");
    for (const city of ["bengaluru", "Bengaluru", "bangalore"]) {
      const { places, suggestions } = (await suggest(`q=b&city=${city}`)).json;
      assert.equal(places[0].city, "Bengaluru", city);
      assert.deepEqual(new Set(places.map((p) => p.name)), new Set(all.map((p) => p.name)), city);
      const own = places.filter((p) => p.city === "Bengaluru").length;
      assert.ok(places.slice(own).every((p) => p.city !== "Bengaluru"), city);
      assert.ok(suggestions.length > 0 && suggestions.every((s) => s.city === "Bengaluru"), city);
    }
    const elsewhere = (await suggest("q=kor&city=pune")).json;
    assert.deepEqual(elsewhere.places, (await suggest("q=kor")).json.places, "a count is the place's own");
    assert.deepEqual(elsewhere.suggestions, []);

    assert.ok((await suggest("q=a")).json.places.length <= 6);
  });

  it("refuses a missing or overlong text, and can be rate limited", async () => {
    assert.equal((await suggest("")).status, 400);
    assert.equal((await suggest(`q=${"a".repeat(81)}`)).status, 400);
    await mock.scenario({ suggest: "rate-limited" });
    const limited = await suggest("q=kor");
    assert.equal(limited.status, 429);
    assert.equal(limited.headers.get("retry-after"), "60");
  });
});

describe("home and trending (§3.4, §3.11)", () => {
  it("a takeover city shows only the hero and organic listings", async () => {
    const r = (await mock.api("/api/v1/home/mumbai")).json;
    assert.equal(r.takeover, true);
    assert.deepEqual(r.sections.map((s) => s.id), ["takeover", "also-here"]);
    assert.equal(r.sections[0].listings.length, 1);
    assert.ok(r.sections[0].listings[0].promotion.impressionToken.startsWith("v1."));
    assert.ok(!r.sections[1].listings.some((l) => l.id === r.sections[0].listings[0].id));
  });

  it("a city with views shows featured, trending and recent; thin cities only recent; empty cities nothing", async () => {
    const blr = (await mock.api("/api/v1/home/bengaluru")).json;
    assert.deepEqual(blr.sections.map((s) => s.id), ["featured", "trending", "recent"]);
    assert.equal(blr.sections[0].kind, "PROMOTED");
    assert.deepEqual((await mock.api("/api/v1/home/pune")).json.sections.map((s) => s.id), ["recent"]);
    assert.deepEqual((await mock.api("/api/v1/home/jaipur")).json.sections, []);
    assert.equal((await mock.api("/api/v1/home/atlantis")).json.code, "city_not_found");
    assert.equal((await mock.api("/api/v1/home/bangalore")).json.city.slug, "bengaluru");
    assert.equal((await mock.api("/api/v1/home")).json.sections[0].id, "hero");
  });

  it("trending is empty below the threshold", async () => {
    assert.ok((await mock.api("/api/v1/search/trending?city=bengaluru")).json.length > 0);
    assert.deepEqual((await mock.api("/api/v1/search/trending?city=pune")).json, []);
  });
});

describe("promoted serving (§3.10)", () => {
  const promoted = (q) => mock.api(`/api/v1/search/promoted?${q}`);

  it("serves at most three live, matching SEARCH_TOP items with valid tokens and never a closed listing", async () => {
    await mock.scenario({ shuffle: "off" });
    const r = await promoted("surfaces=SEARCH_TOP,SEARCH_SIDEBAR&city=bengaluru&listingType=RENT");
    assert.equal(r.status, 200);
    assert.ok(r.json.top.length >= 1 && r.json.top.length <= 3);
    assert.deepEqual(r.json.top.map((t) => t.position), r.json.top.map((_, i) => i + 1));
    for (const item of r.json.top) {
      assert.notEqual(item.listing.ref, "g0ne0001");
      assert.equal(item.listing.listingType, "RENT");
      const claims = verifyToken("promo", item.impressionToken);
      assert.equal(claims.p, item.placementId);
      assert.equal(claims.s, "SEARCH_TOP");
      assert.equal(claims.c, "WEB");
    }
    assert.equal(r.json.sidebar.length, 1);
    assert.ok(!r.json.top.some((t) => t.listing.id === r.json.sidebar[0].listing.id));
    assert.deepEqual(r.json.context, { citySlug: "bengaluru", localitySlug: null, listingType: "RENT" });
  });

  it("LOCALITY_TOP fills first for one locality; no listing type means at most two and no SEARCH_TOP", async () => {
    await mock.scenario({ shuffle: "off" });
    const one = (await promoted("surfaces=SEARCH_TOP,LOCALITY_TOP&city=bengaluru&listingType=RENT&localitySlugs=bengaluru-koramangala")).json;
    assert.equal(one.top[0].surface, "LOCALITY_TOP");
    const untyped = (await promoted("surfaces=SEARCH_TOP,LOCALITY_TOP&city=bengaluru&localitySlugs=bengaluru-koramangala")).json;
    assert.ok(untyped.top.length <= 2 && untyped.top.every((t) => t.surface === "LOCALITY_TOP"));
  });

  it("the similar rail excludes the seller's own homes, offices and opted-out listings", async () => {
    const rail = (await promoted("surfaces=SIMILAR_RAIL&forListing=b1r2k0a1")).json.rail;
    assert.ok(rail.length >= 1 && rail.length <= 2);
    assert.ok(rail.every((i) => i.listing.ref !== "b1r2k0a1" && i.listing.listingType === "RENT"));
    assert.deepEqual((await promoted("surfaces=SIMILAR_RAIL&forListing=b1n0ff1a")).json.rail, []);
    assert.deepEqual((await promoted("surfaces=SIMILAR_RAIL&forListing=b1r2k0a6")).json.rail, []);
    assert.equal((await promoted("surfaces=SIMILAR_RAIL,SEARCH_TOP&forListing=b1r2k0a1&city=bengaluru")).status, 400);
  });

  it("refuses unknown or non-served surfaces and a missing city", async () => {
    assert.equal((await promoted("surfaces=ALERT_EMAIL&city=bengaluru")).status, 400);
    assert.equal((await promoted("surfaces=NOPE&city=bengaluru")).status, 400);
    assert.equal((await promoted("surfaces=SEARCH_TOP")).status, 400);
    assert.equal((await promoted("city=bengaluru")).status, 400);
  });

  it("promoted=empty and promoted=failopen return empty slots", async () => {
    await mock.scenario({ promoted: "empty" });
    assert.deepEqual((await promoted("surfaces=SEARCH_TOP&city=bengaluru&listingType=RENT")).json.top, []);
    await mock.scenario({ promoted: "failopen" });
    const r = await promoted("surfaces=SEARCH_TOP&city=bengaluru&listingType=RENT");
    assert.deepEqual(r.json.top, []);
    assert.equal(r.headers.get("cache-control"), "public, max-age=10");
  });
});

describe("discovery (§3.12)", () => {
  it("relaxations offer filters to drop, a wider budget and nearby localities", async () => {
    const r = (await mock.api("/api/v1/search/relaxations?city=bengaluru&listingType=RENT&bedrooms=3&maxPrice=30000&localitySlugs=bengaluru-koramangala")).json;
    assert.equal(typeof r.total, "number");
    assert.ok(r.removeFilters.length >= 1);
    assert.ok(r.removeFilters.every((f) => f.count > r.total));
    assert.ok(Array.isArray(r.nearbyLocalities));
  });

  it("stats are for live listings in the place; unknown places 404", async () => {
    const r = await mock.api("/api/v1/search/stats?citySlug=bengaluru&localitySlug=bengaluru-koramangala");
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("cache-control"), "public, max-age=600");
    assert.ok(r.json.live.rent >= 5);
    assert.equal(r.json.medianRentByBhk.find((m) => m.bedrooms === 2).count >= 3, true);
    assert.equal((await mock.api("/api/v1/search/stats?citySlug=kochi")).status, 404);
    assert.equal((await mock.api("/api/v1/search/stats?citySlug=pune&localitySlug=bengaluru-koramangala")).status, 404);
    const empty = (await mock.api("/api/v1/search/stats?citySlug=jaipur")).json;
    assert.deepEqual(empty.live, { rent: 0, sale: 0 });
  });

  it("nearby localities are sorted by distance", async () => {
    const rows = (await mock.api("/api/v1/search/nearby-localities?localitySlug=bengaluru-koramangala")).json;
    assert.ok(rows.length >= 3);
    assert.ok(!rows.some((r) => r.slug === "bengaluru-koramangala"));
    for (let i = 1; i < rows.length; i += 1) assert.ok(rows[i].distanceKm >= rows[i - 1].distanceKm);
  });

  it("map returns pins when zoomed in and clusters when zoomed out", async () => {
    const box = "bbox=77.5,12.8,77.8,13.1&city=bengaluru";
    const pins = (await mock.api(`/api/v1/search/map?${box}&zoom=14`)).json;
    assert.ok(pins.total > 0 && pins.pins.length === pins.total);
    const clusters = (await mock.api(`/api/v1/search/map?${box}&zoom=10`)).json;
    assert.equal(clusters.total, pins.total);
    assert.equal(clusters.clusters.reduce((n, c) => n + c.count, 0), pins.total);
    assert.equal((await mock.api("/api/v1/search/map?city=bengaluru")).status, 400);
  });
});

describe("control endpoints and scenarios", () => {
  it("lists fixtures, accounts and scenario keys", async () => {
    const f = (await mock.api("/__fixtures")).json;
    assert.ok(f.named && f.accounts.some((a) => a.key === "owner") && f.scenarios.groups.includes("similar"));
    assert.equal(f.otpCode, "123456");
  });

  it("UAT-192: similar=slow-then-500 answers 500 after about two seconds", async () => {
    await mock.scenario({ similar: "slow-then-500" });
    const started = Date.now();
    const r = await mock.api("/api/v1/properties/b1r2k0a1/similar");
    assert.equal(r.status, 500);
    assert.ok(Date.now() - started >= 1900);
    await mock.scenario({ similar: "ok" });
    assert.equal((await mock.api("/api/v1/properties/b1r2k0a1/similar")).status, 200);
  });

  it("a scoped switch applies only to matching requests; reset clears switches", async () => {
    await mock.scenario({ seo: "500@b1r2k0a1" });
    assert.equal((await mock.api("/api/v1/seo/listings/b1r2k0a1")).status, 500);
    assert.equal((await mock.api("/api/v1/seo/listings/k7m2x9qa")).status, 200);
    await mock.reset();
    assert.equal((await mock.api("/api/v1/seo/listings/b1r2k0a1")).status, 200);
    assert.deepEqual((await mock.api("/__scenario")).json.scenarios, {});
  });

  it("503 and down modes", async () => {
    await mock.scenario({ search: "503" });
    assert.equal((await mock.api("/api/v1/search?city=pune")).json.code, "temporarily_unavailable");
    await mock.scenario({ search: "down" });
    await assert.rejects(fetch(`${mock.url}/api/v1/search?city=pune`));
  });

  it("records whether the edge key was trusted, wrong or absent, never its value", async () => {
    await mock.api("/api/v1/seo/listings/k7m2x9qa", { headers: { "X-Nivas-Edge-Key": "test-edge-key" } });
    await mock.api("/api/v1/seo/listings/k7m2x9qa", { headers: { "X-Nivas-Edge-Key": "nope" } });
    await mock.api("/api/v1/seo/listings/k7m2x9qa");
    const rows = (await mock.recorded("request")).filter((r) => r.path === "/api/v1/seo/listings/k7m2x9qa");
    assert.deepEqual(rows.map((r) => r.edgeKey), ["trusted", "wrong", "absent"]);
    assert.doesNotMatch(JSON.stringify(await mock.recorded()), /test-edge-key/);
    assert.equal((await mock.api("/__recorded", { method: "DELETE" })).status, 204);
    assert.deepEqual(await mock.recorded("request"), []);
  });

  it("PATCH /__listings changes a fixture for one test", async () => {
    await mock.api("/__listings/b1r2k0a1", { method: "PATCH", body: { status: "RENTED" } });
    assert.equal((await mock.api("/api/v1/seo/listings/b1r2k0a1")).status, 410);
  });

  it("PATCH /__listings and /__users seed hostile free text the API's own checks refuse (W2-GATE runtime checks)", async () => {
    await mock.api("/__listings/b1r2k0a3", { method: "PATCH", body: { reraId: "Call 98765 43210 x@y.in", description: "ring 98765-43210", captions: [null, "98765 / 43210"] } });
    const detail = (await mock.api("/api/v1/seo/listings/b1r2k0a3")).json;
    assert.equal(detail.reraId, "Call 98765 43210 x@y.in");
    assert.equal(detail.description, "ring 98765-43210");
    assert.equal(detail.images[1].caption, "98765 / 43210");
    const agent = await mock.api("/__users/agent", { method: "PATCH", body: { fullName: "9876543210", agencyName: "Sharma Realty seller.leak@example.com", agentReraNumber: "call 9876543210" } });
    assert.equal(agent.status, 200);
    const seller = (await mock.api("/api/v1/seo/listings/b1r2k0a3")).json.seller;
    assert.equal(seller.displayName, "9876543210");
    assert.equal(seller.agencyName, "Sharma Realty seller.leak@example.com");
    assert.equal(seller.reraNumber, "call 9876543210");
    assert.equal((await mock.api("/__users/nobody-here", { method: "PATCH", body: { fullName: "x" } })).status, 404);
  });

  it("serves images and the stand-in checkout script", async () => {
    const img = await fetch(`${mock.url}/__img/k7m2x9qa/2.jpg`);
    assert.equal(img.headers.get("content-type"), "image/jpeg");
    assert.ok((await img.arrayBuffer()).byteLength > 1000);
    const js = await (await fetch(`${mock.url}/__checkout.js`)).text();
    assert.match(js, /window\.Razorpay/);
  });
});

describe("canned fixtures (--fixtures)", () => {
  const file = join(tmpdir(), `mock-canned-${process.pid}.json`);
  writeFileSync(file, JSON.stringify({
    "GET /api/v1/seo/listings/k7m2x9qa": { status: 200, body: { canned: true } },
    "GET /api/v1/search?city=pune": { status: 503, headers: { "Retry-After": "5" }, body: { code: "temporarily_unavailable" } },
  }));
  const canned = startTestMock({ fixtures: file });

  it("answers exact METHOD path?query keys before the routes", async () => {
    assert.deepEqual((await canned.api("/api/v1/seo/listings/k7m2x9qa")).json, { canned: true });
    const r = await canned.api("/api/v1/search?city=pune");
    assert.equal(r.status, 503);
    assert.equal(r.headers.get("retry-after"), "5");
    assert.equal((await canned.api("/api/v1/search?city=bengaluru")).status, 200);
  });
});

describe("RC fixes (DEC-108 c, e)", () => {
  it("search 400s about one parameter name it with code invalid_parameter (W3-QA1-BE2-1)", async () => {
    const cases = [
      ["/api/v1/search?city=bengaluru&minPrice=50000&maxPrice=10000", "minPrice"],
      ["/api/v1/search/promoted?surfaces=SIMILAR_RAIL,SEARCH_TOP&forListing=00000000-0000-4000-8000-000000000000", "surfaces"],
      ["/api/v1/search/promoted?surfaces=SEARCH_TOP&listingType=RENT&city=bengaluru&furnishing=FURNISHED", "furnishing"],
      ["/api/v1/search?city=bengaluru&bedrooms=-1", "bedrooms"],
    ];
    for (const [path, field] of cases) {
      const r = await mock.api(path);
      assert.equal(r.status, 400, path);
      assert.equal(r.json.code, "invalid_parameter");
      assert.equal(r.json.errors[0].field, field);
      assert.equal(r.json.errors[0].code, "invalid_parameter");
      assert.ok(r.json.errors[0].message);
    }
    assert.equal((await mock.api("/api/v1/search?city=bengaluru&furnishing=SEMI_FURNISHED")).status, 200);
  });

  it("home pages send a strong ETag and Last-Modified and answer 304 (W3-QA1-BE2-3)", async () => {
    for (const path of ["/api/v1/home", "/api/v1/home/bengaluru"]) {
      const first = await mock.api(path);
      const etag = first.headers.get("etag");
      assert.match(etag, /^"home-[0-9a-f]+"$/);
      assert.equal((await mock.api(path)).headers.get("etag"), etag, "the same content, the same ETag (tokens aside)");
      const lastModified = first.headers.get("last-modified");
      assert.ok(Date.parse(lastModified));
      const byTag = await mock.api(path, { headers: { "If-None-Match": etag } });
      assert.equal(byTag.status, 304);
      assert.equal(byTag.text, "");
      assert.equal(byTag.headers.get("cache-control"), first.headers.get("cache-control"));
      assert.equal((await mock.api(path, { headers: { "If-Modified-Since": lastModified } })).status, 304);
      assert.equal((await mock.api(path, { headers: { "If-None-Match": '"other"', "If-Modified-Since": lastModified } })).status, 200);
    }
  });
});
