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
