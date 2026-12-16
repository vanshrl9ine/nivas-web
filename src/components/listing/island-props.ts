import type { ContactListing } from "@/components/contact/contact-listing";
import type { ListingParams } from "@/lib/analytics";
import type { SeoListingDetail, SeoSeller } from "@/lib/api/types-seo";

/**
 * What a listing page hands to its client islands, built field by field on the
 * server (wave-0 review S-3). A TypeScript `Pick` narrows only the type: the
 * whole object would still be serialised into the RSC payload of every page.
 * These functions copy exactly the allowed keys, nothing else.
 */

export const CONTACT_LISTING_KEYS = [
  "id",
  "ref",
  "title",
  "status",
  "listingType",
  "propertyType",
  "price",
  "bedrooms",
  "city",
  "locality",
  "contactPreference",
] as const satisfies readonly (keyof ContactListing)[];

export function contactListingProps(listing: SeoListingDetail): ContactListing {
  return {
    id: listing.id,
    ref: listing.ref,
    title: listing.title,
    status: listing.status,
    listingType: listing.listingType,
    propertyType: listing.propertyType,
    price: listing.price,
    bedrooms: listing.bedrooms,
    city: { slug: listing.city.slug, name: listing.city.name, state: listing.city.state },
    locality: listing.locality
      ? { slug: listing.locality.slug, urlSlug: listing.locality.urlSlug, name: listing.locality.name }
      : null,
    contactPreference: listing.contactPreference,
  };
}

export function sellerProps(seller: SeoSeller): SeoSeller {
  return {
    displayName: seller.displayName,
    type: seller.type,
    phoneVerified: seller.phoneVerified,
    agencyName: seller.agencyName ?? null,
    reraNumber: seller.reraNumber ?? null,
    reraState: seller.reraState ?? null,
  };
}

/** GA listing params for a listing page (`view_item`, shortlist). */
export function detailParams(listing: SeoListingDetail): ListingParams {
  const params: ListingParams = {
    listing_id: listing.id,
    listing_type: listing.listingType,
    property_type: listing.propertyType,
    city: listing.city.name,
    price: listing.price,
  };
  if (listing.locality) params.locality = listing.locality.name;
  if (listing.bedrooms != null) params.bedrooms = listing.bedrooms;
  return params;
}

/** GA listing params for a card summary: only defined values cross into the island. */
export function summaryParams(summary: {
  id: string;
  listingType?: ListingParams["listing_type"] | null;
  propertyType?: ListingParams["property_type"] | null;
  city?: string | null;
  localityName?: string | null;
  bedrooms?: number | null;
  price?: number | null;
}): ListingParams {
  const params: ListingParams = { listing_id: summary.id };
  if (summary.listingType) params.listing_type = summary.listingType;
  if (summary.propertyType) params.property_type = summary.propertyType;
  if (summary.city) params.city = summary.city;
  if (summary.localityName) params.locality = summary.localityName;
  if (summary.bedrooms != null) params.bedrooms = summary.bedrooms;
  if (summary.price != null) params.price = summary.price;
  return params;
}
