import type { ListingParams } from "@/lib/analytics";
import type { SeoListingDetail } from "@/lib/api/types-seo";

/**
 * The public listing fields the contact surfaces read: a slice of the SEO
 * detail (`GET /seo/listings/{ref}`, §3.2), so the detail page passes that
 * object as it is. No contact data: the number arrives only from a reveal.
 */
export type ContactListing = Pick<
  SeoListingDetail,
  | "id"
  | "ref"
  | "title"
  | "status"
  | "listingType"
  | "propertyType"
  | "price"
  | "bedrooms"
  | "city"
  | "locality"
  | "contactPreference"
>;

/** The GA listing parameters for an enquiry from a contact surface: no personal data. */
export function contactListingParams(listing: ContactListing): ListingParams {
  return {
    listing_id: listing.id,
    listing_type: listing.listingType,
    property_type: listing.propertyType,
    city: listing.city?.name,
    locality: listing.locality?.name,
    bedrooms: listing.bedrooms ?? undefined,
    price: listing.price,
  };
}

/** The contact card's element id: the mobile bar gives way while it is on screen. */
export const CONTACT_CARD_ID = "contact";
