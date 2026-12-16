import type {
  ContactPreference,
  ListingType,
  PropertyStatus,
  PropertyType,
} from "@/lib/api/types";

/**
 * The public listing fields the contact surfaces read: a subset of the SEO
 * detail (`GET /seo/listings/{ref}`, §3.2), so the detail page passes that
 * object as it is. No contact data: the number arrives only from a reveal.
 */
export interface ContactListing {
  id: string;
  ref: string;
  title: string;
  status: PropertyStatus;
  listingType: ListingType;
  propertyType: PropertyType;
  /** Rupees: monthly rent or sale price. */
  price: number;
  bedrooms: number | null;
  city: { slug: string; name: string };
  locality: { slug: string; urlSlug: string; name: string } | null;
  contactPreference: ContactPreference;
}
