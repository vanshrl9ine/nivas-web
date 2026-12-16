import { describe, expect, it } from "vitest";

import { filterAppliedEvents } from "@/lib/filter-events";

describe("filterAppliedEvents (FE2-26)", () => {
  it("reports single choices in lower case, and clearing as any", () => {
    expect(filterAppliedEvents({ listingType: "RENT" })).toEqual([
      { filter_name: "listing_type", filter_value: "rent" },
    ]);
    expect(filterAppliedEvents({ sellerType: undefined })).toEqual([
      { filter_name: "seller_type", filter_value: "any" },
    ]);
  });

  it("reports a city change with the localities it clears", () => {
    expect(filterAppliedEvents({ city: "bengaluru", localitySlugs: undefined })).toEqual([
      { filter_name: "city", filter_value: "bengaluru" },
      { filter_name: "locality", filter_value: "any" },
    ]);
  });

  it("reports lists sorted, so the same choice reads the same", () => {
    expect(filterAppliedEvents({ bedrooms: [3, 1] })).toEqual([
      { filter_name: "bedrooms", filter_value: "1,3" },
    ]);
    expect(filterAppliedEvents({ propertyTypes: ["VILLA", "APARTMENT"] })).toEqual([
      { filter_name: "property_type", filter_value: "apartment,villa" },
    ]);
  });

  it("reports a range as one event", () => {
    expect(filterAppliedEvents({ minPrice: 10000, maxPrice: undefined })).toEqual([
      { filter_name: "price", filter_value: "10000-" },
    ]);
    expect(filterAppliedEvents({ minAreaSqft: undefined, maxAreaSqft: undefined })).toEqual([
      { filter_name: "area", filter_value: "any" },
    ]);
  });

  it("never reports the keyword box or map bounds", () => {
    expect(filterAppliedEvents({ q: "near my office, call 98765 43210", lat: 12.9 })).toEqual([]);
  });
});
