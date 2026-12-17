import { describe, expect, it } from "vitest";

import type { SitemapBucket } from "@/lib/api/types-seo";

import { cityCounts, indexableCities, indexableLandings, indexableLocalities, isCityIndexable, isListIndexable } from "./indexability";

function bucket(over: Partial<SitemapBucket>): SitemapBucket {
  return {
    listingType: "RENT",
    propertyType: "APARTMENT",
    bedrooms: 2,
    sellerType: "OWNER",
    citySlug: "bengaluru",
    localitySlug: "bengaluru-koramangala",
    localityUrlSlug: "koramangala",
    count: 1,
    minPrice: 10000,
    lastModified: "2026-12-01T00:00:00Z",
    ...over,
  };
}

describe("thresholds", () => {
  it("indexes a city from one listing and a list from three", () => {
    expect(isCityIndexable(0)).toBe(false);
    expect(isCityIndexable(1)).toBe(true);
    expect(isListIndexable(2)).toBe(false);
    expect(isListIndexable(3)).toBe(true);
  });
});

describe("cityCounts", () => {
  it("sums every bucket of a city, with or without a locality", () => {
    const counts = cityCounts([
      bucket({ count: 3 }),
      bucket({ listingType: "SALE", count: 2 }),
      bucket({ localitySlug: null, localityUrlSlug: null, count: 1 }),
      bucket({ citySlug: "pune", localitySlug: "pune-baner", localityUrlSlug: "baner", count: 4 }),
    ]);
    expect(counts.get("bengaluru")).toBe(6);
    expect(counts.get("pune")).toBe(4);
    expect(counts.has("mumbai")).toBe(false);
  });

  it("ignores empty or malformed counts", () => {
    const counts = cityCounts([bucket({ count: 0 }), bucket({ count: Number.NaN }), bucket({ count: -2 })]);
    expect(counts.size).toBe(0);
  });
});

const ACTIVE = new Set(["bengaluru", "pune"]);

describe("sitemap roll-ups", () => {
  const buckets = [
    bucket({ count: 2, lastModified: "2026-12-02T00:00:00Z" }),
    bucket({ bedrooms: 3, count: 1, lastModified: "2026-12-05T00:00:00Z" }),
    bucket({ propertyType: "VILLA", bedrooms: 5, sellerType: "AGENT", count: 3 }),
    bucket({ listingType: "SALE", propertyType: "PLOT", bedrooms: null, count: 3, localitySlug: null, localityUrlSlug: null }),
    bucket({ propertyType: "OFFICE", bedrooms: null, count: 9 }),
    bucket({ citySlug: "qacity", localitySlug: "qacity-qatown", localityUrlSlug: "qatown", count: 50 }),
  ];

  it("lists cities with a listing, in active cities only", () => {
    expect(indexableCities(buckets, ACTIVE)).toEqual([
      { path: "/city/bengaluru", count: 18, lastmod: "2026-12-05T00:00:00.000Z" },
    ]);
  });

  it("lists localities with at least three", () => {
    expect(indexableLocalities(buckets, ACTIVE).map((p) => [p.path, p.count])).toEqual([["/city/bengaluru/koramangala", 15]]);
    expect(indexableLocalities([bucket({ count: 2 })], ACTIVE)).toEqual([]);
  });

  it("rolls buckets up into the landings a search would fill, at three or more", () => {
    const paths = indexableLandings(buckets, ACTIVE).map((p) => `${p.path}=${p.count}`);
    expect(paths).toEqual([
      "/buy/plots-in-bengaluru=3",
      "/buy/plots-in-bengaluru-by-owner=3",
      "/buy/properties-in-bengaluru=3",
      "/buy/properties-in-bengaluru-by-owner=3",
      "/rent/4-bhk-properties-in-bengaluru=3",
      "/rent/4-bhk-properties-in-koramangala-bengaluru=3",
      "/rent/4-bhk-villas-in-bengaluru=3",
      "/rent/4-bhk-villas-in-koramangala-bengaluru=3",
      "/rent/flats-in-bengaluru=3",
      "/rent/flats-in-bengaluru-by-owner=3",
      "/rent/flats-in-koramangala-bengaluru=3",
      "/rent/flats-in-koramangala-bengaluru-by-owner=3",
      "/rent/office-spaces-in-bengaluru=9",
      "/rent/office-spaces-in-koramangala-bengaluru=9",
      "/rent/properties-in-bengaluru=6",
      "/rent/properties-in-bengaluru-by-owner=3",
      "/rent/properties-in-koramangala-bengaluru=6",
      "/rent/properties-in-koramangala-bengaluru-by-owner=3",
      "/rent/villas-in-bengaluru=3",
      "/rent/villas-in-koramangala-bengaluru=3",
    ]);
    // 4+ BHK collects 5 bedrooms; the AGENT villas have no by-owner landing; offices are
    // only in office-spaces (FE1-23), never in "properties" or by owner; no qacity.
    expect(paths.join()).not.toMatch(/office-spaces[a-z-]*by-owner|bhk-office|villas-in-[a-z-]*by-owner|qacity|qatown/);
  });

  it("counts only OWNER buckets towards a by-owner landing, never unknown seller types", () => {
    const pages = indexableLandings(
      [bucket({ count: 2 }), bucket({ bedrooms: 3, sellerType: "AGENT", count: 5 }), bucket({ sellerType: null, count: 4 })],
      ACTIVE,
    );
    const counts = Object.fromEntries(pages.map((p) => [p.path, p.count]));
    expect(counts["/rent/flats-in-bengaluru"]).toBe(11);
    expect(counts["/rent/flats-in-bengaluru-by-owner"]).toBeUndefined();
  });

  it("lists commercial landings at three or more, never with a BHK or by owner (FE1-23)", () => {
    const pages = indexableLandings(
      [
        bucket({ citySlug: "pune", localitySlug: "pune-baner", localityUrlSlug: "baner", propertyType: "OFFICE", bedrooms: null, count: 3 }),
        bucket({ citySlug: "pune", localitySlug: "pune-baner", localityUrlSlug: "baner", propertyType: "SHOP", bedrooms: 2, count: 2 }),
        bucket({ citySlug: "pune", listingType: "SALE", propertyType: "SHOP", bedrooms: null, count: 4, localitySlug: null, localityUrlSlug: null }),
      ],
      ACTIVE,
    );
    expect(pages.map((p) => `${p.path}=${p.count}`)).toEqual([
      "/buy/shops-in-pune=4",
      "/rent/office-spaces-in-baner-pune=3",
      "/rent/office-spaces-in-pune=3",
    ]);
  });
});
