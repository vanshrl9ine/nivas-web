import { describe, expect, it } from "vitest";

import type { PromotedServeResponse } from "@/lib/api/types-seo";

import { promotedItem } from "./fixtures.test-helpers";
import {
  INLINE_SPOTLIGHT_AFTER,
  layoutSearchPromoted,
  MOBILE_THIRD_AFTER,
  searchPromotedParams,
  searchSurfaces,
} from "./search-layout";

describe("searchSurfaces (F-02, F-03, F-04)", () => {
  it("asks for nothing on a national search", () => {
    expect(searchSurfaces({ listingType: "RENT", bedrooms: [2] })).toEqual([]);
    expect(searchPromotedParams({ listingType: "RENT" })).toBeNull();
  });

  it("asks for the top and the spotlight on page 1", () => {
    expect(searchSurfaces({ city: "bengaluru", listingType: "RENT" })).toEqual([
      "SEARCH_TOP",
      "SEARCH_SIDEBAR",
    ]);
  });

  it("adds LOCALITY_TOP first for exactly one locality", () => {
    expect(searchSurfaces({ city: "bengaluru", localitySlugs: ["bengaluru-koramangala"] })).toEqual(
      ["LOCALITY_TOP", "SEARCH_TOP", "SEARCH_SIDEBAR"],
    );
    expect(
      searchSurfaces({
        city: "bengaluru",
        localitySlugs: ["bengaluru-koramangala", "bengaluru-indiranagar"],
      }),
    ).toEqual(["SEARCH_TOP", "SEARCH_SIDEBAR"]);
  });

  it("asks only for the spotlight after page 1", () => {
    expect(searchSurfaces({ city: "bengaluru", page: 1 })).toEqual(["SEARCH_SIDEBAR"]);
  });

  it("sends the search's own criteria without sort, page or size, on every sort", () => {
    for (const sort of ["NEWEST", "PRICE_ASC", "PRICE_DESC"] as const) {
      expect(
        searchPromotedParams({
          city: "bengaluru",
          listingType: "RENT",
          bedrooms: [2],
          sort,
          size: 24,
        }),
      ).toEqual({
        city: "bengaluru",
        listingType: "RENT",
        bedrooms: [2],
        surfaces: ["SEARCH_TOP", "SEARCH_SIDEBAR"],
      });
    }
  });
});

describe("layoutSearchPromoted (PL-6)", () => {
  const base = promotedItem();
  const item = (surface: "SEARCH_TOP" | "SEARCH_SIDEBAR", position: number, id: string) => ({
    ...base,
    surface,
    position,
    impressionToken: id,
    listing: { ...base.listing, id },
  });
  const top = [1, 2, 3].map((n) => item("SEARCH_TOP", n, `t${n}`));
  const spotlight = item("SEARCH_SIDEBAR", 1, "s1");
  const answer = (overrides: Partial<PromotedServeResponse> = {}): PromotedServeResponse => ({
    context: { citySlug: "bengaluru", localitySlug: null, listingType: "RENT" },
    top,
    sidebar: [spotlight],
    rail: [],
    ...overrides,
  });

  it("puts two before the results, the third after #5 and the spotlight after #8 on phones", () => {
    const layout = layoutSearchPromoted(answer(), 24);
    expect(layout.above.map((item) => item.impressionToken)).toEqual(["t1", "t2"]);
    expect(layout.third?.impressionToken).toBe("t3");
    expect(layout.thirdAfter).toBe(MOBILE_THIRD_AFTER);
    expect(layout.spotlight?.impressionToken).toBe("s1");
    expect(layout.spotlightAfter).toBe(INLINE_SPOTLIGHT_AFTER);
  });

  it("follows the last result on a short page", () => {
    const layout = layoutSearchPromoted(answer(), 3);
    expect(layout.thirdAfter).toBe(3);
    expect(layout.spotlightAfter).toBe(3);
  });

  it("collapses to nothing without an answer, without matches, or without results", () => {
    for (const layout of [
      layoutSearchPromoted(null, 24),
      layoutSearchPromoted(answer({ top: [], sidebar: [] }), 24),
      layoutSearchPromoted(answer(), 0),
    ]) {
      expect(layout.above).toEqual([]);
      expect(layout.third).toBeNull();
      expect(layout.spotlight).toBeNull();
    }
  });

  it("has no spotlight column when the answer has no spotlight", () => {
    expect(layoutSearchPromoted(answer({ sidebar: [] }), 24).spotlight).toBeNull();
  });
});
