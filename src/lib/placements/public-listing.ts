/**
 * What a promoted card may carry into the browser (review W1-FE2-1, §3.2,
 * DEC-52(b)). PromotedSlot is a client component, so whatever object it gets
 * is serialised into the RSC payload of every public page that shows it. A
 * TypeScript type only narrows what the compiler sees; these functions copy
 * the fields a promoted card renders, one by one, and nothing else: no
 * seller title, no coordinates, no seller type, and no field the API adds
 * later.
 */

import type { PromotedServeItem, SeoPropertySummary } from "@/lib/api/types-seo";

/** The fields PromotedSlot and PropertyCard render for a promoted home. */
export const PROMOTED_LISTING_KEYS = [
  "id",
  "ref",
  "slug",
  "listingType",
  "propertyType",
  "price",
  "pricePerSqft",
  "bedrooms",
  "bathrooms",
  "areaSqft",
  "furnishing",
  "city",
  "citySlug",
  "localityName",
  "localitySlug",
  "coverImageUrl",
  "publishedAt",
] as const satisfies readonly (keyof SeoPropertySummary)[];

/**
 * The promoted home with only the whitelisted fields set. Everything else
 * the summary type requires is blank: `title` is empty (cards show the
 * generated headline), the rest null.
 */
export function promotedListing(listing: SeoPropertySummary): SeoPropertySummary {
  return {
    id: listing.id,
    ref: listing.ref ?? null,
    slug: listing.slug ?? null,
    listingType: listing.listingType,
    propertyType: listing.propertyType,
    price: listing.price,
    pricePerSqft: listing.pricePerSqft ?? null,
    bedrooms: listing.bedrooms ?? null,
    bathrooms: listing.bathrooms ?? null,
    areaSqft: listing.areaSqft ?? null,
    furnishing: listing.furnishing ?? null,
    city: listing.city ?? null,
    citySlug: listing.citySlug ?? null,
    localityName: listing.localityName ?? null,
    localitySlug: listing.localitySlug ?? null,
    coverImageUrl: listing.coverImageUrl ?? null,
    publishedAt: listing.publishedAt ?? null,
    title: "",
    localityUrlSlug: null,
    sellerType: null,
    latitude: null,
    longitude: null,
    verified: null,
    possessionStatus: null,
    priceDropPercent: null,
    imageCount: null,
    viewCount: null,
    distanceKm: null,
    score: null,
  };
}

/** One serve item with its promotion fields and the whitelisted listing, nothing else. */
export function promotedServeItem(item: PromotedServeItem): PromotedServeItem {
  return {
    surface: item.surface,
    position: item.position,
    creativeSlot: item.creativeSlot,
    placementId: item.placementId,
    impressionToken: item.impressionToken,
    listing: promotedListing(item.listing),
  };
}
