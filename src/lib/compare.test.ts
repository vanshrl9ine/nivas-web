import { describe, expect, it } from "vitest";

import type { CompareResponse } from "@/lib/api/types";
import { compareHref, compareIds, compareRows } from "@/lib/compare";

const listing = (over: Partial<CompareResponse["listings"][number]>) =>
  ({
    id: "926c77aa-7754-498b-aecb-9ae8eff2045c",
    ref: "b1r2k0a1",
    slug: "2-bhk",
    status: "ACTIVE",
    available: true,
    title: "Flat",
    listingType: "RENT",
    propertyType: "APARTMENT",
    price: 52000,
    bedrooms: 2,
    areaSqft: 1000,
    carpetAreaSqft: 900,
    furnishing: "SEMI_FURNISHED",
    localityName: "Koramangala",
    city: "Bengaluru",
    ...over,
  }) as CompareResponse["listings"][number];

describe("compare (FE1-22)", () => {
  it("reads up to four valid ids, once each", () => {
    expect(compareIds("a1b2c3d4, a1b2c3d4,x,<script>,e5f6g7h8,i9j0k1l2,m3n4o5p6,q7r8s9t0")).toEqual(
      ["a1b2c3d4", "e5f6g7h8", "i9j0k1l2", "m3n4o5p6"],
    );
    expect(compareIds(null)).toEqual([]);
    expect(compareHref(["a", "b", "c", "d", "e"])).toBe("/compare?ids=a,b,c,d");
  });

  it("formats the listing fields and marks the ones that differ", () => {
    const rows = compareRows({
      listings: [listing({}), listing({ id: "2", price: 61000, bedrooms: 3 })],
      rows: [
        { label: "Price", values: ["52000", "61000"], differs: true },
        { label: "Floor", values: ["3", "3"], differs: false },
        { label: "Facing", values: ["East"], differs: false },
        { label: "Parking", values: ["CAR_AND_BIKE", "None"], differs: true },
      ],
      differingCount: 2,
    });
    const byLabel = Object.fromEntries(rows.map((row) => [row.label, row]));
    expect(byLabel.Price).toEqual({
      label: "Price",
      values: ["₹52,000/mo", "₹61,000/mo"],
      differs: true,
    });
    expect(byLabel.Bedrooms.values).toEqual(["2 BHK", "3 BHK"]);
    expect(byLabel.Area.differs).toBe(false);
    expect(byLabel.Floor.values).toEqual(["3", "3"]);
    expect(byLabel.Parking.values).toEqual(["Car and bike", "None"]);
    // a row whose values don't line up with the homes is left out
    expect(byLabel.Facing).toBeUndefined();
    expect(rows.filter((row) => row.label === "Price")).toHaveLength(1);
  });
});
