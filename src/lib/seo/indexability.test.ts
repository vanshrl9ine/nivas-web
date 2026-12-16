import { describe, expect, it } from "vitest";

import type { SitemapBucket } from "@/lib/api/types-seo";

import { cityCounts, isCityIndexable, isListIndexable } from "./indexability";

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
