import type { ListingType, PropertyType } from "@/lib/api/types";
import { humanise } from "@/lib/format";
import { listingHeadline } from "@/lib/seo/listing-text";

/** The fields a generated headline is built from; any may be missing on a stale snapshot. */
export interface HeadlineSource {
  propertyType: PropertyType | null;
  listingType: ListingType | null;
  bedrooms: number | null;
  city: string | null;
  localityName: string | null;
}

/**
 * "2 BHK Apartment for Rent in Koramangala, Bengaluru", built from fields,
 * for every card and table this lane renders in the browser (W2-GATE-4,
 * W2-GATE-5). Never the seller's title: it is free text and can carry a phone
 * number or email that only a verified reveal may show. "Home" when the
 * snapshot is too thin to say what it is.
 */
export function generatedHeadline(source: HeadlineSource): string {
  if (!source.propertyType || !source.listingType) return "Home";
  const city = source.city?.trim() ? humanise(source.city.trim()) : "India";
  return listingHeadline({
    propertyType: source.propertyType,
    listingType: source.listingType,
    bedrooms: source.bedrooms,
    city: { name: city },
    locality: source.localityName?.trim() ? { name: source.localityName.trim() } : null,
  });
}
