/**
 * DEC-05 withdrew "Verified" as a claim about listings (DEC-31(d): no listing
 * is verified any more). No generated title, description, intro or FAQ may
 * make it; "phone verified" (about a person's phone) is the one allowed use.
 * Wave-1 review W1-FE1-4.
 */
import { describe, expect, it } from "vitest";

import { FAQ, GOOD_LISTING, MASKING, ROLES, STEPS, DESCRIPTION, TITLE } from "@/app/post-property/content";
import { guideFaq } from "@/components/city/guide/guide-text";
import type { PropertyType } from "@/lib/api/types";
import type { SearchStats } from "@/lib/api/types-seo";

import { FACET_GROUPS, type LandingCriteria } from "./facets";
import { cityHubDescription, cityHubTitle } from "./hub-text";
import {
  landingDescription,
  landingHeading,
  landingIntro,
  landingTitle,
  localityHubDescription,
  localityHubIntro,
  localityHubTitle,
} from "./landing";
import { listingDescription, listingHeadline, listingTitle } from "./listing-text";

function claimsVerified(text: string): boolean {
  return /verified/i.test(text.replace(/phone[- ]verified/gi, ""));
}

const TYPES: PropertyType[] = ["APARTMENT", "INDEPENDENT_HOUSE", "VILLA", "PENTHOUSE", "STUDIO", "PLOT", "OFFICE", "SHOP"];

const STATS: SearchStats = {
  asOf: "2026-12-16",
  live: { rent: 12, sale: 5 },
  medianRentByBhk: [{ bedrooms: 2, median: 32000, count: 6 }],
  salePrice: { min: 4_500_000, max: 12_000_000, count: 5 },
  typeMix: [{ propertyType: "APARTMENT", count: 14 }],
  ownerListings: { rent: 4, sale: 1 },
};

function generated(): string[] {
  const texts: string[] = [];
  for (const group of FACET_GROUPS) {
    for (const listingType of ["RENT", "SALE"] as const) {
      for (const bedrooms of [null, 2] as const) {
        for (const byOwner of [false, true]) {
          const criteria = { listingType, group, bedrooms, citySlug: "pune", byOwner } as LandingCriteria;
          for (const count of [0, 1, 12]) {
            texts.push(
              landingTitle(criteria, "Pune"),
              landingHeading(criteria, "Pune"),
              landingDescription(criteria, "Pune", count, count ? 21000 : null),
              landingIntro({
                criteria,
                place: "Baner, Pune",
                count,
                minPrice: 21000,
                maxPrice: 60000,
                medianPrice: 32000,
                topLocalities: ["Baner", "Wakad"],
              }),
            );
          }
        }
      }
    }
  }
  for (const count of [0, 1, 40]) {
    texts.push(
      cityHubTitle("Pune"),
      cityHubDescription("Pune", count, ["Baner", "Wakad"]),
      localityHubTitle("Baner", "Pune"),
      localityHubDescription({ localityName: "Baner", cityName: "Pune", count, minRent: 21000, minSalePrice: 4_500_000 }),
      localityHubIntro({ place: "Baner, Pune", count, rentCount: count, saleCount: 0, minRent: 21000, minSalePrice: null }),
    );
  }
  for (const propertyType of TYPES) {
    for (const listingType of ["RENT", "SALE"] as const) {
      const fields = {
        propertyType,
        bedrooms: 2,
        listingType,
        price: 32000,
        city: { name: "Pune" },
        locality: { name: "Baner" },
        furnishing: "SEMI_FURNISHED",
        carpetAreaSqft: 900,
        availableFrom: "2027-01-01",
        amenities: ["LIFT", "PARKING"],
      } as unknown as Parameters<typeof listingDescription>[0];
      texts.push(listingHeadline(fields), listingTitle(fields), listingDescription(fields));
    }
  }
  for (const entry of guideFaq({ name: "Baner", fullName: "Baner, Pune", kind: "locality" }, STATS)) {
    texts.push(entry.question, entry.answer);
  }
  texts.push(TITLE, DESCRIPTION, ...GOOD_LISTING, ...MASKING);
  for (const step of STEPS) texts.push(step.title, step.text);
  for (const role of ROLES) texts.push(role.title, role.text);
  for (const entry of FAQ) texts.push(entry.question, entry.answer);
  return texts;
}

describe("no 'verified' claim in generated copy (W1-FE1-4)", () => {
  it("finds none across landings, hubs, listings, guides and /post-property", () => {
    const texts = generated();
    expect(texts.length).toBeGreaterThan(500);
    expect(texts.filter(claimsVerified)).toEqual([]);
  });

  it("allows 'phone verified'", () => {
    expect(claimsVerified("Seller's phone verified")).toBe(false);
    expect(claimsVerified("Verified listings from owners")).toBe(true);
  });
});
