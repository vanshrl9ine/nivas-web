import { describe, expect, it } from "vitest";

import type { SeoListingDetail } from "@/lib/api/types-seo";

import type { PromotedServeItem, SeoPropertySummary } from "@/lib/api/types-seo";

import {
  cardSummaryProps,
  CONTACT_LISTING_KEYS,
  contactListingProps,
  detailParams,
  promotedItemProps,
  sellerProps,
  summaryParams,
} from "./island-props";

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

/** A ten-digit run, with or without separators: a phone number in the HTML. */
const PHONE_RUN = /\d(?:[\s-]?\d){9}/;

describe("titles in island props (wave-1 review W1-FE1-1)", () => {
  it("gives the contact islands the generated headline, never the seller's title", () => {
    const detail = { ...DETAIL, title: "3BHK Koramangala call 9876543210 now" } as SeoListingDetail;
    const props = contactListingProps(detail);
    expect(props.title).toBe("3 BHK Independent House for Sale in Koramangala, Bengaluru");
    expect(JSON.stringify(props)).not.toMatch(PHONE_RUN);
  });

  const SUMMARY = {
    id: "s1",
    ref: "b1r2k0a1",
    slug: "2-bhk-apartment-for-rent-in-indiranagar-bengaluru",
    title: "2BHK Indiranagar WhatsApp 98450-12345",
    listingType: "RENT",
    propertyType: "APARTMENT",
    price: 42000,
    pricePerSqft: null,
    bedrooms: 2,
    bathrooms: 2,
    areaSqft: 1100,
    furnishing: "SEMI_FURNISHED",
    localityName: "Indiranagar",
    city: "Bengaluru",
    citySlug: "bengaluru",
    localitySlug: "bengaluru-indiranagar",
    localityUrlSlug: "indiranagar",
    sellerType: "OWNER",
    latitude: 12.97194,
    longitude: 77.64115,
    verified: true,
    possessionStatus: null,
    priceDropPercent: 0,
    imageCount: 4,
    coverImageUrl: "https://img/1.jpg",
    viewCount: 321,
    publishedAt: "2026-12-01T10:00:00Z",
    distanceKm: null,
    score: 7.5,
    description: "Call 98450 12345",
  } as unknown as SeoPropertySummary;

  it("strips a promoted card's title, coordinates, counts and unknown fields", () => {
    const item = {
      surface: "SEARCH_TOP",
      position: 1,
      creativeSlot: "card",
      placementId: "p1",
      impressionToken: "tok",
      listing: SUMMARY,
    } as PromotedServeItem;
    const props = promotedItemProps(item);
    expect(props.listing.title).toBe("2 BHK Apartment for Rent in Indiranagar, Bengaluru");
    expect(props.listing).toMatchObject({ latitude: null, longitude: null, viewCount: null, score: null, verified: null });
    expect(props.listing).not.toHaveProperty("description");
    expect(props).toMatchObject({ impressionToken: "tok", placementId: "p1", creativeSlot: "card" });
    const text = JSON.stringify(props);
    expect(text).not.toMatch(PHONE_RUN);
    expect(text).not.toMatch(/12\.97|77\.64|321/);
    // A pasted cover URL loses its query (W2-GATE-7).
    expect(
      cardSummaryProps({ ...SUMMARY, coverImageUrl: "https://img/1.jpg?c=9876543210" } as SeoPropertySummary).coverImageUrl,
    ).toBe("https://img/1.jpg");
    // What the card shows still crosses.
    expect(cardSummaryProps(SUMMARY)).toMatchObject({ ref: "b1r2k0a1", price: 42000, coverImageUrl: "https://img/1.jpg" });
  });
});

describe("seller props (wave-2 gate W2-GATE-1)", () => {
  const seller = (over: Partial<SeoListingDetail["seller"]>) => sellerProps({ ...DETAIL.seller, ...over });

  it("replaces a name carrying contact details with Owner or Agent", () => {
    for (const displayName of ["9876543210", "a@b.com", "98765 43210 S.", "priya (at) gmail (dot) com", "\u096f\u096e\u096d\u096c\u096b\u096a\u096b\u096a\u096d\u0966"]) {
      expect(seller({ displayName, type: "OWNER" }).displayName, displayName).toBe("Owner");
      expect(seller({ displayName, type: "AGENT" }).displayName, displayName).toBe("Agent");
    }
    expect(seller({ displayName: "", type: "OWNER" }).displayName).toBe("Owner");
    expect(seller({ displayName: "Priya S." }).displayName).toBe("Priya S.");
  });

  it("drops an agency name or agent RERA number that is not one", () => {
    const agent = seller({
      type: "AGENT",
      agencyName: "Homes call 98765-43210",
      reraNumber: "ring 9876543210",
      reraState: "Karnataka",
    });
    expect(agent.agencyName).toBeNull();
    expect(agent.reraNumber).toBeNull();
    const good = seller({ type: "AGENT", agencyName: "Sharma Realty", reraNumber: "PRM/KA/RERA/1251/446/AG/180601/001234" });
    expect(good).toMatchObject({ agencyName: "Sharma Realty", reraNumber: "PRM/KA/RERA/1251/446/AG/180601/001234" });
  });

  it("serialises no contact details for a hostile seller", () => {
    const props = seller({
      displayName: "priya@gmail.com",
      type: "AGENT",
      agencyName: "x@y.in Realty",
      reraNumber: "98765 43210",
      reraState: "9876543210",
    });
    const text = JSON.stringify(props);
    expect(text).not.toMatch(PHONE_RUN);
    expect(text).not.toMatch(/@|gmail/);
  });
});
