import { describe, expect, it } from "vitest";

import type { SeoHomeListing, SeoHomeSection } from "@/lib/api/types-seo";

import { numberPromoted, promotedItemOf } from "./home-sections";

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
});
