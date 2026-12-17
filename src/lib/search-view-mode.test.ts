import { describe, expect, it } from "vitest";

import { mapTilesConfigured } from "@/lib/map-tiles";
import { searchViewMode, withSearchView } from "@/lib/search-view-mode";

describe("search view mode (FE2-30)", () => {
  it("is the map only when asked for and maps are configured", () => {
    expect(searchViewMode(new URLSearchParams("view=map"), true)).toBe("map");
    expect(searchViewMode(new URLSearchParams("view=map"), false)).toBe("list");
    expect(searchViewMode(new URLSearchParams("view=grid"), true)).toBe("list");
    expect(searchViewMode(new URLSearchParams(""), true)).toBe("list");
  });

  it("keeps the criteria and adds or drops the view", () => {
    const criteria = new URLSearchParams("city=bengaluru&listingType=RENT");
    expect(withSearchView(criteria, "map")).toBe(
      "/search?city=bengaluru&listingType=RENT&view=map",
    );
    expect(withSearchView(new URLSearchParams("city=pune&view=map"), "list")).toBe(
      "/search?city=pune",
    );
    expect(withSearchView(new URLSearchParams(), "list")).toBe("/search");
  });

  it("needs a tile URL for any map", () => {
    expect(mapTilesConfigured(undefined)).toBe(false);
    expect(mapTilesConfigured("  ")).toBe(false);
    expect(mapTilesConfigured("https://tiles.example/{z}/{x}/{y}.png")).toBe(true);
  });
});
