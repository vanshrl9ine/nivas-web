import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { sitemapFile, sitemapIndex } from "./sitemaps";

const fetchMock = vi.fn<typeof fetch>();
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("NIVAS_INTERNAL_API_BASE_URL", "http://api.test");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://www.nivas.in");
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const CITIES = [
  { slug: "pune", name: "Pune", state: "Maharashtra", latitude: 0, longitude: 0, active: true, pincodePrefixes: [] },
];
const BUCKET = {
  listingType: "RENT",
  propertyType: "APARTMENT",
  bedrooms: 2,
  sellerType: "AGENT",
  citySlug: "pune",
  localitySlug: "pune-baner",
  localityUrlSlug: "baner",
  count: 4,
  minPrice: 20000,
  lastModified: "2026-12-03T00:00:00Z",
};

function route(url: string): Response {
  if (url.endsWith("/api/v1/places/cities")) return json(200, CITIES);
  if (url.includes("/api/v1/seo/sitemap/buckets")) return json(200, { buckets: [BUCKET], after: null });
  if (url.endsWith("/api/v1/seo/sitemap/listings")) {
    return json(200, { shardSize: 10000, shards: [{ shard: 0, count: 2, lastModified: "2026-12-04T00:00:00Z" }] });
  }
  if (url.endsWith("/api/v1/seo/sitemap/listings/0")) {
    return json(200, {
      shard: 0,
      items: [
        { ref: "k7m2x9qa", slug: "2-bhk-apartment-for-rent-in-baner-pune", propertyType: "APARTMENT", listingType: "RENT", sellerType: "AGENT", lastModified: "2026-12-04T00:00:00Z", images: ["https://m/1.jpg"] },
        { ref: "b1n0ff1a", slug: "office-space-for-rent-in-baner-pune", propertyType: "OFFICE", listingType: "RENT", sellerType: "AGENT", lastModified: "2026-12-04T00:00:00Z", images: [] },
        { ref: "BAD", slug: "x", propertyType: "APARTMENT", listingType: "RENT", sellerType: "AGENT", lastModified: "", images: [] },
      ],
    });
  }
  return json(404, { code: "not_found" });
}

describe("sitemaps", () => {
  beforeEach(() => fetchMock.mockImplementation(async (input) => route(String(input))));

  it("indexes every non-empty child with its latest lastmod", async () => {
    const xml = await sitemapIndex();
    expect(xml).toContain("<loc>https://www.nivas.in/sitemaps/static.xml</loc>");
    expect(xml).toContain("<loc>https://www.nivas.in/sitemaps/cities.xml</loc><lastmod>2026-12-03T00:00:00.000Z</lastmod>");
    expect(xml).toContain("<loc>https://www.nivas.in/sitemaps/listings-0.xml</loc><lastmod>2026-12-04T00:00:00.000Z</lastmod>");
  });

  it("lists indexable listings only, with canonical URLs and photos", async () => {
    const xml = await sitemapFile({ kind: "listings", shard: 0 });
    expect(xml).toContain("<loc>https://www.nivas.in/properties/2-bhk-apartment-for-rent-in-baner-pune-k7m2x9qa</loc>");
    expect(xml).toContain("<image:loc>https://m/1.jpg</image:loc>");
    expect(xml).not.toContain("office-space");
    expect(xml).not.toContain("BAD");
  });

  it("answers null (404) for a shard that does not exist", async () => {
    expect(await sitemapFile({ kind: "listings", shard: 7 })).toBeNull();
  });

  it("writes the root as the page's canonical and hubs over their thresholds", async () => {
    expect(await sitemapFile({ kind: "static" })).toContain("<loc>https://www.nivas.in</loc>");
    expect(await sitemapFile({ kind: "localities" })).toContain("<loc>https://www.nivas.in/city/pune/baner</loc>");
    const landings = await sitemapFile({ kind: "landings" });
    expect(landings).toContain("<loc>https://www.nivas.in/rent/2-bhk-flats-in-baner-pune</loc>");
    expect(landings).not.toContain("by-owner");
  });
});
