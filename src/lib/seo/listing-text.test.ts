import { describe, expect, it } from "vitest";

import {
  DESCRIPTION_BUDGET,
  listingDescription,
  listingHeadline,
  listingPriceText,
  listingSubject,
  listingTitle,
  TITLE_LIMIT,
} from "./listing-text";

const RENT = {
  propertyType: "APARTMENT" as const,
  bedrooms: 2,
  listingType: "RENT" as const,
  price: 63500,
  city: { name: "Bengaluru" },
  locality: { name: "Koramangala" },
  furnishing: "SEMI_FURNISHED" as const,
  carpetAreaSqft: 900,
  availableFrom: "2027-01-01",
  amenities: ["LIFT" as const, "PARKING" as const],
};

describe("listing words", () => {
  it("builds the headline from fields, never the seller's title", () => {
    expect(listingHeadline(RENT)).toBe("2 BHK Apartment for Rent in Koramangala, Bengaluru");
    expect(listingHeadline({ ...RENT, locality: null })).toBe("2 BHK Apartment for Rent in Bengaluru");
    expect(listingSubject({ propertyType: "STUDIO", bedrooms: 1 })).toBe("Studio Apartment");
    expect(listingSubject({ propertyType: "OFFICE", bedrooms: 3 })).toBe("Office Space");
    expect(listingSubject({ propertyType: "VILLA", bedrooms: 0 })).toBe("Villa");
  });

  it("formats prices with the rupee sign", () => {
    expect(listingPriceText(63500, "RENT")).toBe("₹63,500/month");
    expect(listingPriceText(15400000, "SALE")).toBe("₹1.54 Cr");
    expect(listingPriceText(9500000, "SALE")).toBe("₹95 Lakh");
  });

  it("keeps the whole title within 65 characters, preferring the price over the brand", () => {
    expect(listingTitle(RENT)).toBe("2 BHK Apartment for Rent in Koramangala, Bengaluru: ₹63,500/month");
    expect(listingTitle({ ...RENT, locality: { name: "HSR" } })).toBe(
      "2 BHK Apartment for Rent in HSR, Bengaluru: ₹63,500/month | Nivas",
    );
    const sale = { ...RENT, propertyType: "INDEPENDENT_HOUSE" as const, listingType: "SALE" as const, price: 15400000 };
    expect(listingTitle(sale)).toBe("2 BHK Independent House for Sale in Koramangala, Bengaluru");
    const longer = { ...sale, locality: { name: "Koramangala 5th Block Extension" } };
    expect(listingTitle(longer)).toBe("2 BHK Independent House for Sale in Bengaluru: ₹1.54 Cr | Nivas");
    for (const fields of [RENT, sale, longer]) expect(listingTitle(fields).length).toBeLessThanOrEqual(TITLE_LIMIT);
  });

  it("writes the description from fields within 155 characters", () => {
    expect(listingDescription(RENT)).toBe(
      "Semi-furnished 2 BHK apartment, 900 sq ft, for rent in Koramangala, Bengaluru at ₹63,500/month. Available Jan 2027. Lift, parking.",
    );
    const busy = {
      ...RENT,
      locality: { name: "A very long locality name that goes on and on" },
      amenities: ["LIFT", "PARKING", "GYM", "SWIMMING_POOL"] as never,
    };
    expect(listingDescription(busy).length).toBeLessThanOrEqual(DESCRIPTION_BUDGET);
  });
});
