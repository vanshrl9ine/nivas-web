import {
  PROPERTY_TYPES,
  type ListingType,
  type NotificationPromotion,
  type PropertyType,
} from "@/lib/api/types";
import type { PromotedServeItem } from "@/lib/api/types-seo";

/** What the canonical listing slug says (`2-bhk-apartment-for-rent-in-…`), when it says it. */
export function slugFacts(slug: string | null | undefined): {
  listingType: ListingType | null;
  propertyType: PropertyType | null;
} {
  const match = /^(.*?)-for-(rent|sale)-in-/.exec(slug ?? "");
  if (!match) return { listingType: null, propertyType: null };
  const words = match[1];
  // Longest first, so "independent-house" is not read as something shorter.
  const propertyType =
    [...PROPERTY_TYPES]
      .sort((a, b) => b.length - a.length)
      .find((type) => words.includes(type.toLowerCase().replace(/_/g, "-"))) ?? null;
  return { listingType: match[2] === "rent" ? "RENT" : "SALE", propertyType };
}

function citySlugOf(name: string | null): string | null {
  const slug = (name ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return slug || null;
}

/**
 * An in-app alert's sponsored home (§3.16, F-07) as a promoted item, so it is
 * labelled, viewability-tracked and counted like every other slot: GA
 * `promotion_id=ALERT_EMAIL`, `creative_slot=alert_inapp_1`, the beacon gets
 * the in-app token. Null when the block is incomplete (no token, no listing):
 * a sponsored home that can't be counted isn't shown.
 */
export function alertPromotionItem(
  promotion: NotificationPromotion | null | undefined,
): PromotedServeItem | null {
  if (!promotion?.impressionToken || !promotion.listing?.id) return null;
  const listing = promotion.listing;
  const facts = slugFacts(listing.slug);
  return {
    surface: "ALERT_EMAIL",
    position: 1,
    creativeSlot: promotion.creativeSlot || "alert_inapp_1",
    placementId: promotion.placementId ?? "",
    impressionToken: promotion.impressionToken,
    listing: {
      id: listing.id,
      ref: listing.ref ?? null,
      slug: listing.slug ?? null,
      title: listing.title,
      listingType: facts.listingType ?? "RENT",
      propertyType: facts.propertyType ?? "APARTMENT",
      price: listing.price,
      pricePerSqft: null,
      bedrooms: listing.bedrooms,
      bathrooms: null,
      areaSqft: null,
      furnishing: null,
      localityName: listing.localityName,
      city: listing.city,
      citySlug: citySlugOf(listing.city),
      localitySlug: null,
      localityUrlSlug: null,
      sellerType: null,
      latitude: null,
      longitude: null,
      verified: null,
      possessionStatus: null,
      priceDropPercent: null,
      imageCount: null,
      coverImageUrl: listing.coverImageUrl,
      viewCount: null,
      publishedAt: null,
      distanceKm: null,
      score: null,
    },
  };
}
