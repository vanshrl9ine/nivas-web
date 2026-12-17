import { describe, expect, it } from "vitest";

import { findPersonalData } from "../../../e2e/pii.mjs";

import { promotedItem } from "./fixtures.test-helpers";
import { normalisePromoted } from "./normalise";
import { PROMOTED_LISTING_KEYS, promotedListing, promotedServeItem } from "./public-listing";

/** A serve item as a careless or newer API might send it. */
function leakyItem() {
  const item = promotedItem();
  return {
    ...item,
    internalNote: "owner asked for top slot",
    listing: {
      ...item.listing,
      pricePerSqft: 38,
      title: "Call 98765 43210 or mail me@seller.example",
      description: "Owner Ravi, 98765 43210",
      ownerPhone: "+919876543210",
      latitude: 12.9351,
      longitude: 77.6245,
      sellerType: "OWNER" as const,
    },
  };
}

describe("promotedListing (W1-FE2-1)", () => {
  it("keeps exactly the fields a promoted card renders", () => {
    const listing = promotedListing(leakyItem().listing);
    const set = Object.entries(listing)
      .filter(([, value]) => value !== null && value !== "")
      .map(([key]) => key)
      .sort();
    expect(set).toEqual([...PROMOTED_LISTING_KEYS].sort());
    expect(listing).toMatchObject({ id: promotedItem().listing.id, ref: "b1r2k0a1", price: 42000 });
  });

  it("serialises with no title, coordinates, seller data or unknown fields", () => {
    const text = JSON.stringify(promotedServeItem(leakyItem()));
    expect(text).not.toMatch(
      /Call|98765|seller\.example|Ravi|ownerPhone|internalNote|12\.93|77\.62/,
    );
    expect(text).not.toContain('"OWNER"');
    expect(findPersonalData(text)).toEqual([]);
    expect(JSON.parse(text).listing.title).toBe("");
  });

  it("is what normalisePromoted hands to the page", () => {
    const served = normalisePromoted({ top: [leakyItem()], sidebar: [], rail: [] });
    expect(served.top).toEqual([promotedServeItem(leakyItem())]);
    expect(JSON.stringify(served)).not.toContain("98765");
  });
});
