import type { ContactListing } from "@/components/contact/contact-listing";
import type { ListingParams } from "@/lib/analytics";
import type { PromotedServeItem, SeoListingDetail, SeoPropertySummary, SeoSeller } from "@/lib/api/types-seo";
import { listingHeadline, summaryHeadline } from "@/lib/seo/listing-text";
import { publicImageUrl } from "@/lib/seo/images";
import { hasContactDetails, normaliseForContactCheck, publicReraId } from "@/lib/seo/redact";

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

/**
 * The contact card and sticky bar get the generated headline as `title`
 * (wave-1 review W1-FE1-1): the seller's own title is free text that can carry
 * a phone number, and island props are serialised into the page's HTML.
 */
export function contactListingProps(listing: SeoListingDetail): ContactListing {
  return {
    id: listing.id,
    ref: listing.ref,
    title: listingHeadline(listing),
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

/**
 * The seller as the contact islands may show it (W2-GATE-1). The name, agency
 * name and agent RERA number are account free text: a name with contact
 * details in it becomes "Owner" or "Agent", an agency name with any is left
 * out, and the RERA number is shown only with a registration's shape.
 */
export function sellerProps(seller: SeoSeller): SeoSeller {
  const fallback = seller.type === "AGENT" ? "Agent" : "Owner";
  const name = (seller.displayName ?? "").trim();
  const agency = seller.agencyName?.trim() || null;
  return {
    displayName: name && !hasContactDetails(name) ? normaliseForContactCheck(name) : fallback,
    type: seller.type,
    phoneVerified: seller.phoneVerified,
    agencyName: agency && !hasContactDetails(agency) ? normaliseForContactCheck(agency) : null,
    reraNumber: publicReraId(seller.reraNumber),
    reraState: seller.reraState && /^[\p{L} .-]{2,40}$/u.test(seller.reraState) ? seller.reraState : null,
  };
}

/**
 * A card summary as it may cross into a client island (fe2's `PromotedSlot`
 * renders `PropertyCard` on the client, so its whole `item` is in the page's
 * HTML): the generated headline instead of the seller's title, and no
 * coordinates, view count, score or retired "verified" flag. Copied key by
 * key so a field the API adds later stays on the server.
 */
export function cardSummaryProps(summary: SeoPropertySummary): SeoPropertySummary {
  return {
    id: summary.id,
    ref: summary.ref,
    slug: summary.slug,
    title: summaryHeadline(summary),
    listingType: summary.listingType,
    propertyType: summary.propertyType,
    price: summary.price,
    pricePerSqft: summary.pricePerSqft,
    bedrooms: summary.bedrooms,
    bathrooms: summary.bathrooms,
    areaSqft: summary.areaSqft,
    ...(summary.carpetAreaSqft !== undefined ? { carpetAreaSqft: summary.carpetAreaSqft } : {}),
    furnishing: summary.furnishing,
    localityName: summary.localityName,
    city: summary.city,
    citySlug: summary.citySlug,
    localitySlug: summary.localitySlug,
    localityUrlSlug: summary.localityUrlSlug,
    sellerType: summary.sellerType,
    latitude: null,
    longitude: null,
    verified: null,
    possessionStatus: summary.possessionStatus,
    priceDropPercent: summary.priceDropPercent,
    imageCount: summary.imageCount,
    coverImageUrl: publicImageUrl(summary.coverImageUrl),
    viewCount: null,
    publishedAt: summary.publishedAt,
    distanceKm: summary.distanceKm,
    score: null,
  };
}

/** A promoted item for `PromotedSlot`: the promotion block as is, the listing through `cardSummaryProps`. */
export function promotedItemProps(item: PromotedServeItem): PromotedServeItem {
  return {
    surface: item.surface,
    position: item.position,
    creativeSlot: item.creativeSlot,
    placementId: item.placementId,
    impressionToken: item.impressionToken,
    listing: cardSummaryProps(item.listing),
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
