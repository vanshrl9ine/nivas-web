// No personal data in any public read (wave-0 review S-1): the same phone and
// email patterns the SEO suite runs over public HTML (e2e/pii.mjs), run over
// every public GET the mock serves, so a fixture can neither hide a real number
// nor trip a false alarm. Runtime ids are random, so the anchoring of the
// pattern is tested too, not only today's fixtures.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { excerpt, findPersonalData, phonePattern } from "../../pii.mjs";
import { newId } from "../lib/util.mjs";
import { startTestMock } from "./helpers.mjs";

const mock = startTestMock();

describe("the shared phone and email patterns (e2e/pii.mjs)", () => {
  it("find Indian mobile numbers in the usual spellings", () => {
    for (const text of [
      "Call 9876543210 now",
      "+91 9876543210",
      "+91-9876543210",
      "+919876543210",
      "919876543210",
      "91 98765 43210",
      "tel:6000000001",
      "98765 43210",
      "(9876543210)",
      '"phone":"7012345678"',
    ]) {
      const found = findPersonalData(text);
      assert.equal(found.filter((f) => f.kind === "phone").length, 1, text);
    }
  });

  it("do not match inside ids, refs, prices or longer digit runs", () => {
    for (const text of [
      "d2cd117b-5a30-4a57-ba76-6173155289b9", // review S-1: "6173155289" inside a UUID
      "5a62f0ab-31e1-42c8-89f0-598274823722", // review S-1: "9827482372" inside a UUID
      "/properties/2-bhk-apartment-for-rent-in-koramangala-bengaluru-b1r2k0a1",
      "₹15400000",
      "98765432101234",
      "listing_no 69876543210",
      "x9876543210",
    ]) {
      assert.deepEqual(findPersonalData(text), [], text);
    }
  });

  it("never match inside 2,000 random runtime ids", () => {
    for (let i = 0; i < 2000; i += 1) {
      const id = newId("privacy-test");
      assert.equal(id.match(phonePattern()), null, id);
    }
  });

  it("find email addresses, but not image file names or allowed company domains", () => {
    assert.equal(findPersonalData("write to priya.s@example.com").length, 1);
    assert.equal(findPersonalData("seeker+1@nivas.test").length, 1);
    assert.deepEqual(findPersonalData('srcset="logo@2x.png 2x"'), []);
    assert.deepEqual(findPersonalData("grievance@nivas.example", { allowEmailDomains: ["nivas.example"] }), []);
    assert.deepEqual(findPersonalData("help@support.nivas.example", { allowEmailDomains: ["nivas.example"] }), []);
  });
});

/** Every public (anonymous) GET path the website or a crawler can reach, built from the fixtures. */
async function publicPaths() {
  const fixtures = (await mock.api("/__fixtures")).json;
  const paths = new Set([
    "/api/v1/places/cities",
    "/api/v1/localities/cities",
    "/api/v1/home",
    "/api/v1/search/trending",
    "/api/v1/search?size=100",
    "/api/v1/seo/sitemap/listings",
    "/api/v1/seo/sitemap/buckets",
    "/api/v1/packages",
  ]);
  for (const city of fixtures.cities) {
    paths.add(`/api/v1/places/resolve?city=${city.slug}`);
    paths.add(`/api/v1/home/${city.slug}`);
    paths.add(`/api/v1/search?city=${city.slug}&size=100`);
    paths.add(`/api/v1/search/stats?city=${city.slug}`);
    paths.add(`/api/v1/search/nearby-localities?city=${city.slug}`);
    paths.add(`/api/v1/localities?city=${city.slug}`);
    for (const surfaces of ["SEARCH_TOP,SEARCH_SIDEBAR", "LOCALITY_TOP"]) {
      for (const listingType of ["RENT", "SALE"]) {
        paths.add(`/api/v1/search/promoted?surfaces=${surfaces}&city=${city.slug}&listingType=${listingType}`);
      }
    }
  }
  for (const locality of fixtures.localities) {
    paths.add(`/api/v1/places/resolve?city=${locality.citySlug}&locality=${locality.urlSlug}`);
    paths.add(`/api/v1/search?city=${locality.citySlug}&localitySlugs=${locality.slug}&size=100`);
    paths.add(`/api/v1/search/promoted?surfaces=LOCALITY_TOP&city=${locality.citySlug}&localitySlugs=${locality.slug}`);
    paths.add(`/api/v1/search/relaxations?city=${locality.citySlug}&localitySlugs=${locality.slug}&bedrooms=4`);
  }
  for (const listing of fixtures.listings) {
    paths.add(`/api/v1/seo/listings/${listing.ref}`);
    paths.add(`/api/v1/seo/listings/resolve?ref=${listing.ref}`);
    paths.add(`/api/v1/seo/listings/resolve?id=${listing.id}`);
    paths.add(`/api/v1/properties/${listing.id}`);
    paths.add(`/api/v1/properties/${listing.id}/similar?size=12`);
    paths.add(`/api/v1/search/promoted?surfaces=SIMILAR_RAIL&listingId=${listing.id}`);
  }
  const shards = (await mock.api("/api/v1/seo/sitemap/listings")).json?.shards ?? [];
  for (const { shard } of shards) paths.add(`/api/v1/seo/sitemap/listings/${shard}`);
  return [...paths];
}

describe("public reads carry no personal data (S-1)", () => {
  it("no phone number or email address in any public GET body", async () => {
    const paths = await publicPaths();
    assert.ok(paths.length > 150, `only ${paths.length} public paths`);
    const problems = [];
    let answered = 0;
    for (const path of paths) {
      const res = await mock.api(path);
      if (res.status >= 500) problems.push(`${path} → ${res.status}`);
      if (res.status < 300 || res.status === 410) answered += 1;
      for (const hit of findPersonalData(res.text)) {
        problems.push(`${path}: ${hit.kind} "${hit.value}" in …${excerpt(res.text, hit.index)}…`);
      }
    }
    assert.ok(answered > 100, `only ${answered} of ${paths.length} public reads answered`);
    assert.deepEqual(problems, []);
  });
});
