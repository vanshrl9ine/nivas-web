import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import type { SeoHomeListing, SeoHomeSection } from "@/lib/api/types-seo";

import { firstShownPromoted, numberPromoted, PROMOTED_GRID, promotedItemOf } from "./home-sections";

const listing = (id: string, promoted: boolean): SeoHomeListing =>
  ({
    id,
    ref: null,
    slug: null,
    promotion: promoted
      ? { surface: "CITY_HOME_HERO", position: 1, creativeSlot: "x_1", placementId: `p-${id}`, impressionToken: `t-${id}` }
      : null,
  }) as unknown as SeoHomeListing;

describe("home sections", () => {
  it("never turns an item without a promotion block into a promoted card", () => {
    expect(promotedItemOf(listing("a", false))).toBeNull();
    const item = promotedItemOf(listing("b", true));
    expect(item?.impressionToken).toBe("t-b");
    expect(item?.listing.id).toBe("b");
    expect(item?.listing).not.toHaveProperty("promotion");
  });

  it("numbers promoted cards across sections and skips organic ones", () => {
    const sections: SeoHomeSection[] = [
      { id: "takeover", title: "Featured", kind: "PROMOTED", listings: [listing("a", true)] },
      { id: "recent", title: "Recent", kind: "ORGANIC", listings: [listing("b", false)] },
      { id: "featured", title: "More", kind: "PROMOTED", listings: [listing("c", false), listing("d", true)] },
    ];
    const numbered = numberPromoted(sections);
    expect(numbered.map((s) => s.map((x) => [x.item.listing.id, x.position]))).toEqual([[["a", 1]], [], [["d", 2]]]);
  });

  it("shows About promoted listings once, at the first promoted section that renders a card (PL-4)", () => {
    const sections: SeoHomeSection[] = [
      { id: "recent", title: "Recent", kind: "ORGANIC", listings: [listing("a", false)] },
      { id: "takeover", title: "Featured", kind: "PROMOTED", listings: [listing("b", false)] },
      { id: "featured", title: "More", kind: "PROMOTED", listings: [listing("c", true)] },
      { id: "spotlight", title: "Spotlight", kind: "PROMOTED", listings: [listing("d", true)] },
    ];
    expect(firstShownPromoted(sections)).toBe(2);
    expect(firstShownPromoted(sections.slice(0, 2))).toBe(-1);
    const source = readFileSync("src/components/city/home-sections.tsx", "utf8");
    expect(source.match(/<AboutPromotedListings\b/g)).toHaveLength(1);
    expect(source).toContain("sectionIndex === firstPromoted && <AboutPromotedListings />");
  });

  it("lays the takeover out in the same responsive columns as the other promoted sections (PM-SEEKER-08)", () => {
    expect(PROMOTED_GRID.split(" ")).toEqual(expect.arrayContaining(["grid", "sm:grid-cols-2", "lg:grid-cols-3"]));
    const source = readFileSync("src/components/city/home-sections.tsx", "utf8");
    // Every promoted section, takeover or not, uses that grid; no single-column variant is left.
    expect(source).toContain("<div className={PROMOTED_GRID}>");
    expect(source).not.toMatch(/takeover \? "grid/);
  });
});
