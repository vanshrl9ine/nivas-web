import { describe, expect, it, vi } from "vitest";

// The real package throws outside a server bundle; vitest is not one.
vi.mock("server-only", () => ({}));

import { getPromoted } from "@/lib/placements/serve";

describe("getPromoted (wave-0 stub)", () => {
  it("answers in the serve API's shape, with nothing to show", async () => {
    await expect(
      getPromoted({ surfaces: ["SEARCH_TOP"], city: "bengaluru", listingType: "RENT" }),
    ).resolves.toEqual({
      context: { citySlug: null, localitySlug: null, listingType: "RENT" },
      top: [],
      sidebar: [],
      rail: [],
    });
  });
});
