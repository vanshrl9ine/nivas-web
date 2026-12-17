import { describe, expect, it } from "vitest";

import type { CompareResponse } from "@/lib/api/types";

import { shownCompareRows } from "./rows";

const listing = (id: string) =>
  ({
    id,
    ref: null,
    slug: null,
    price: 25000,
    listingType: "RENT",
    bedrooms: 2,
    carpetAreaSqft: 1100,
    furnishing: "SEMI_FURNISHED",
    localityName: "Koramangala",
    city: "Bengaluru",
    propertyType: "APARTMENT",
    available: true,
  }) as unknown as CompareResponse["listings"][number];

const row = (label: string, ...values: (string | null)[]) => ({ label, values: values as string[], differs: new Set(values).size > 1 });

// What GET /api/v1/compare sends today (engagement-service ShortlistService), plus the mock's two rows.
const data = {
  listings: [listing("a"), listing("b"), listing("c")],
  rows: [
    row("Availability", "Available", "No longer available", "Available"),
    row("Price", "25000", "25000", "25000"),
    row("Price per sq.ft", "22.73", "1234.5", null),
    row("Bedrooms", "2", "2", "2"),
    row("Bathrooms", "2", null, "3"),
    row("Area (sq.ft)", "1100", "1100", "1100"),
    row("Furnishing", "SEMI_FURNISHED", "SEMI_FURNISHED", "SEMI_FURNISHED"),
    row("Possession", "READY_TO_MOVE", "UNDER_CONSTRUCTION", null),
    row("Locality", "Koramangala", "Koramangala", "Koramangala"),
    row("City", "Bengaluru", "Bengaluru", "Bengaluru"),
    row("Verified", "false", "false", "true"),
    row("Photos", "8", "0", null),
    row("Floor", "3", "true", "12"),
    row("Facing", "NORTH_EAST", "false", null),
    row("Seller phone", "9876543210", "x", "y"),
    row("Some new field", "true", "false", "true"),
  ],
  differingCount: 0,
} as unknown as CompareResponse;

describe("compare rows shown (PM-SEEKER-01, DEC-112 b)", () => {
  const rows = shownCompareRows(data);
  const byLabel = Object.fromEntries(rows.map((r) => [r.label, r.values]));

  it("shows only the whitelisted rows, never Verified or an unknown row", () => {
    expect(rows.map((r) => r.label)).toEqual([
      "Price",
      "Bedrooms",
      "Area",
      "Furnishing",
      "Locality",
      "City",
      "Type",
      "Availability",
      "Bathrooms",
      "Possession",
      "Photos",
      "Floor",
      "Facing",
    ]);
    // compareRows folds "Price per sq.ft" and "Area (sq.ft)" into its own Price and Area rows.
    expect(rows.map((r) => r.label).join("|")).not.toMatch(/verified|seller phone|new field|per sq/i);
    expect(JSON.stringify(rows)).not.toMatch(/9876543210/);
  });

  it("never shows a raw boolean or null; every value is readable copy", () => {
    for (const r of rows) for (const value of r.values) expect(value, r.label).not.toMatch(/^(?:true|false|null|undefined|)$/i);
    expect(byLabel["Possession"]).toEqual(["Ready to move", "Under construction", "—"]);
    expect(byLabel["Facing"]).toEqual(["North east", "—", "—"]);
    expect(byLabel["Floor"]).toEqual(["3", "—", "12"]);
    expect(byLabel["Bathrooms"]).toEqual(["2", "—", "3"]);
    expect(byLabel["Availability"]).toEqual(["Available", "No longer available", "Available"]);
  });

  it("works out 'differs' from what is shown", () => {
    const facing = rows.find((r) => r.label === "Facing")!;
    expect(facing.differs).toBe(true);
    const bedrooms = rows.find((r) => r.label === "Bedrooms")!;
    expect(bedrooms.differs).toBe(false);
  });
});
