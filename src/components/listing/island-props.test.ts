import { describe, expect, it } from "vitest";

import type { SeoListingDetail } from "@/lib/api/types-seo";

import { CONTACT_LISTING_KEYS, contactListingProps, detailParams, sellerProps, summaryParams } from "./island-props";

const DETAIL = {
  id: "19574e64-c30e-413e-8464-0b9e785fc5af",
  ref: "k7m2x9qa",
  slug: "3-bhk-independent-house-for-sale-in-koramangala-bengaluru",
  status: "ACTIVE",
  listingType: "SALE",
  propertyType: "INDEPENDENT_HOUSE",
  title: "Sunlit 3 BHK near the metro",
  description: "Call 98765 43210",
  price: 15400000,
  bedrooms: 3,
  city: { slug: "bengaluru", name: "Bengaluru", state: "Karnataka", extra: "x" },
  locality: { slug: "bengaluru-koramangala", urlSlug: "koramangala", name: "Koramangala", extra: "x" },
  addressVisibility: "PUBLIC",
  addressLine: "188, 5th Cross",
  latitude: 12.935,
  longitude: 77.625,
  images: [{ url: "https://x/1.jpg" }],
  seller: {
    displayName: "Priya S.",
    type: "OWNER",
    phoneVerified: true,
    agencyName: null,
    reraNumber: null,
    reraState: null,
    phone: "+919876543210",
  },
  contactPreference: "PHONE_AND_ENQUIRY",
  viewCount: 12,
} as unknown as SeoListingDetail;

describe("island props (wave-0 review S-3)", () => {
  it("hands the contact islands exactly the contract keys", () => {
    const props = contactListingProps(DETAIL);
    expect(Object.keys(props).sort()).toEqual([...CONTACT_LISTING_KEYS].sort());
    expect(Object.keys(props.city).sort()).toEqual(["name", "slug", "state"]);
    expect(Object.keys(props.locality!).sort()).toEqual(["name", "slug", "urlSlug"]);
    const text = JSON.stringify(props);
    expect(text).not.toMatch(/98765|188, 5th|description|addressLine|images|viewCount|12\.935/);
  });

  it("copies only the public seller fields", () => {
    const seller = sellerProps(DETAIL.seller);
    expect(Object.keys(seller).sort()).toEqual(
      ["agencyName", "displayName", "phoneVerified", "reraNumber", "reraState", "type"].sort(),
    );
    expect(JSON.stringify(seller)).not.toContain("+91");
  });

  it("builds GA params without whole objects", () => {
    expect(detailParams(DETAIL)).toEqual({
      listing_id: DETAIL.id,
      listing_type: "SALE",
      property_type: "INDEPENDENT_HOUSE",
      city: "Bengaluru",
      locality: "Koramangala",
      bedrooms: 3,
      price: 15400000,
    });
    const summary = { id: "a", city: "Pune", price: 1, viewCount: 9, latitude: 1, score: 2 };
    expect(summaryParams(summary)).toEqual({ listing_id: "a", city: "Pune", price: 1 });
  });
});
