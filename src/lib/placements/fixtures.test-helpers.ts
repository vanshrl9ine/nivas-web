import type { PromotedServeItem } from "@/lib/api/types-seo";

/** A complete serve item (§3.10) for tests. */
export function promotedItem(overrides: Partial<PromotedServeItem> = {}): PromotedServeItem {
  return {
    surface: "SEARCH_TOP",
    position: 1,
    creativeSlot: "search_top_1",
    placementId: "pl-1",
    impressionToken: "v1.eyJ1IjoicHJvbW8ifQ.sig1",
    listing: {
      id: "19574e64-c30e-413e-8464-0b9e785fc5af",
      ref: "b1r2k0a1",
      slug: "2-bhk-apartment-for-rent-in-koramangala-bengaluru",
      citySlug: "bengaluru",
      localitySlug: "bengaluru-koramangala",
      localityUrlSlug: "koramangala",
      sellerType: "OWNER",
      title: "Bright 2 BHK near Forum Mall",
      listingType: "RENT",
      propertyType: "APARTMENT",
      price: 42000,
      pricePerSqft: null,
      bedrooms: 2,
      bathrooms: 2,
      areaSqft: 1100,
      furnishing: "SEMI_FURNISHED",
      localityName: "Koramangala",
      city: "Bengaluru",
      latitude: 12.93,
      longitude: 77.62,
      verified: false,
      possessionStatus: null,
      priceDropPercent: null,
      imageCount: 3,
      coverImageUrl: "https://img.example/cover.jpg",
      viewCount: 12,
      publishedAt: "2026-12-10T09:00:00Z",
      distanceKm: null,
      score: null,
    },
    ...overrides,
  };
}
