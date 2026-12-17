import { beforeEach, describe, expect, it, vi } from "vitest";

const serverGet = vi.fn();
vi.mock("@/lib/server/api", () => ({
  serverGet: (path: string, opts: unknown) => serverGet(path, opts),
}));

import { promotedItem } from "@/lib/placements/fixtures.test-helpers";
import { normalisePromoted } from "@/lib/placements/normalise";
import { promotedServeItem } from "@/lib/placements/public-listing";
import { promotedQuery } from "@/lib/placements/query";
import { getPromoted } from "@/lib/placements/serve";

const EMPTY = {
  context: { citySlug: null, localitySlug: null, listingType: "RENT" },
  top: [],
  sidebar: [],
  rail: [],
};

describe("getPromoted", () => {
  beforeEach(() => {
    serverGet.mockReset();
  });

  it("asks the serve API with the page's query, the edge-keyed server fetch, 60 s and 500 ms", async () => {
    const item = promotedItem();
    serverGet.mockResolvedValue({
      ok: true,
      data: {
        context: { citySlug: "bengaluru", localitySlug: null, listingType: "RENT" },
        top: [item],
        sidebar: [],
        rail: [],
      },
    });
    const result = await getPromoted({
      surfaces: ["SEARCH_TOP", "SEARCH_SIDEBAR"],
      city: "bengaluru",
      listingType: "RENT",
      bedrooms: [2],
      sellerType: "OWNER",
    });
    expect(serverGet).toHaveBeenCalledWith(
      "/api/v1/search/promoted?city=bengaluru&listingType=RENT&sellerType=OWNER&bedrooms=2&surfaces=SEARCH_TOP%2CSEARCH_SIDEBAR",
      { revalidate: 60, tags: ["promoted"], timeoutMs: 500 },
    );
    // Whitelisted on the way in (W1-FE2-1): same promotion, only the card's fields.
    expect(result.top).toEqual([promotedServeItem(item)]);
    expect(result.context.citySlug).toBe("bengaluru");
  });

  it("fails open on a timeout or upstream error", async () => {
    serverGet.mockImplementation(async () => {
      throw new Error("timeout");
    });
    await expect(
      getPromoted({ surfaces: ["SEARCH_TOP"], city: "bengaluru", listingType: "RENT" }),
    ).resolves.toEqual(EMPTY);
  });

  it("fails open on a 404 and on a malformed body", async () => {
    serverGet.mockResolvedValue({ ok: false, status: 404 });
    await expect(
      getPromoted({ surfaces: ["SEARCH_TOP"], city: "x", listingType: "RENT" }),
    ).resolves.toEqual(EMPTY);
    serverGet.mockResolvedValue({ ok: true, data: "<html>" });
    await expect(
      getPromoted({ surfaces: ["SEARCH_TOP"], city: "x", listingType: "RENT" }),
    ).resolves.toEqual(EMPTY);
  });
});

describe("promotedQuery", () => {
  it("adds forListing for the similar rail", () => {
    expect(promotedQuery({ surfaces: ["SIMILAR_RAIL"], forListing: "abc" })).toBe(
      "surfaces=SIMILAR_RAIL&forListing=abc",
    );
  });
});

describe("normalisePromoted", () => {
  it("drops incomplete items: no token, no card", () => {
    const result = normalisePromoted({
      top: [promotedItem({ impressionToken: "" }), { surface: "SEARCH_TOP" }, null, promotedItem()],
    });
    expect(result.top).toHaveLength(1);
    expect(result.sidebar).toEqual([]);
  });

  it("shows a listing at most once across the page's promoted cards (PL-6)", () => {
    const a = promotedItem();
    const b = promotedItem({ placementId: "pl-2", listing: { ...a.listing, id: "other" } });
    const result = normalisePromoted({
      top: [a, a, b],
      sidebar: [promotedItem({ surface: "SEARCH_SIDEBAR", creativeSlot: "search_sidebar_1" })],
    });
    expect(result.top.map((i) => i.listing.id)).toEqual([a.listing.id, "other"]);
    expect(result.sidebar).toEqual([]);
  });

  it("caps top at 3, sidebar at 1 and rail at 2", () => {
    const many = Array.from({ length: 6 }, (_, i) =>
      promotedItem({ placementId: `p${i}`, listing: { ...promotedItem().listing, id: `l${i}` } }),
    );
    const result = normalisePromoted({
      top: many.slice(0, 4),
      sidebar: many.slice(4, 6),
      rail: many,
    });
    expect(result.top).toHaveLength(3);
    expect(result.sidebar).toHaveLength(1);
    expect(result.rail.map((i) => i.listing.id)).toEqual(["l3", "l5"]); // the rest are already shown
  });
});
