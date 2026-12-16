/**
 * LOCAL STUB, written by fe2 in FE2-00. fe1 owns this file (FE1-00, commit
 * 38f05a1 on round2/fe1); at integration take fe1's version and drop this one.
 *
 * It holds only the declarations fe2's code imports, copied unchanged from
 * fe1's file, so fe2's branch compiles against the same shapes: the shared
 * enums, the SEO detail and seller, GoneInfo, the card summary fields, the
 * promoted serve items, relaxations, the map and places cities.
 */

import type {
  Amenity,
  Facing,
  Furnishing,
  ListingType,
  PossessionStatus,
  PropertyStatus,
  PropertySummary,
  PropertyType,
  TenantPreference,
} from "@/lib/api/types";

// -- shared enums --------------------------------------------------------------

export const SELLER_TYPES = ["OWNER", "AGENT"] as const;
export type SellerType = (typeof SELLER_TYPES)[number];

export const ADDRESS_VISIBILITIES = ["PUBLIC", "PRIVATE"] as const;
export type AddressVisibility = (typeof ADDRESS_VISIBILITIES)[number];

export const CONTACT_PREFERENCES = ["PHONE_AND_ENQUIRY", "ENQUIRY_ONLY"] as const;
export type ContactPreference = (typeof CONTACT_PREFERENCES)[number];

/** The statuses a once-published listing can be closed with; each one is a 410 (DEC-02). */
/** The statuses a once-published listing can be closed with; each one is a 410 (DEC-02). */
export const GONE_STATUSES = ["SOLD", "RENTED", "ARCHIVED", "EXPIRED"] as const;
export type GoneStatus = (typeof GONE_STATUSES)[number];

/** `GET /api/v1/places/cities` item. Only active cities, sorted by name. */
export interface PlaceCity {
  slug: string;
  name: string;
  state: string;
  latitude: number;
  longitude: number;
  active: boolean;
  /** Empty until BE1-17 lands. */
  pincodePrefixes: string[];
}

// -- listing identity and the public SEO detail (§3.2) --------------------------

export interface SeoImage {
  url: string;
  caption: string | null;
  width: number | null;
  height: number | null;
  position: number;
  /** 1200×630 derivative; only for uploaded media (BE1-14). */
  og?: string | null;
}

/** The public face of a seller. No id, phone or email, ever. */
export interface SeoSeller {
  /** First name and last initial; "Owner"/"Agent" when empty. */
  displayName: string;
  type: SellerType;
  phoneVerified: boolean;
  /** AGENT only (F-30). */
  agencyName: string | null;
  /** AGENT only. Never put in JSON-LD (T-23). */
  reraNumber: string | null;
  reraState: string | null;
}

/** `GET /api/v1/seo/listings/{ref}` (BE1-04, BE1-16, BE1-22). */
export interface SeoListingDetail {
  id: string;
  ref: string;
  slug: string;
  status: PropertyStatus;
  listingType: ListingType;
  propertyType: PropertyType;
  /** Seller free text: a subheading only, never in title, description or JSON-LD. */
  title: string;
  description: string | null;
  price: number;
  pricePerSqft: number | null;
  maintenanceMonthly: number | null;
  securityDeposit: number | null;
  priceNegotiable: boolean;
  availableFrom: string | null;
  bedrooms: number | null;
  bathrooms: number | null;
  balconies: number | null;
  furnishing: Furnishing | null;
  carpetAreaSqft: number | null;
  builtUpAreaSqft: number | null;
  floorNumber: number | null;
  totalFloors: number | null;
  ageYears: number | null;
  facing: Facing | null;
  possessionStatus: PossessionStatus | null;
  tenantPreference: TenantPreference | null;
  /** Project RERA id (allowed in JSON-LD, T-23). */
  reraId: string | null;
  city: { slug: string; name: string; state: string };
  locality: { slug: string; urlSlug: string; name: string } | null;
  addressVisibility: AddressVisibility;
  /** Only when `addressVisibility` is PUBLIC (F-27). */
  addressLine: string | null;
  pincode: string | null;
  /** Rounded by the API: 2 dp when PRIVATE, 3 dp when PUBLIC. Never re-precise it. */
  latitude: number | null;
  longitude: number | null;
  amenities: Amenity[];
  images: SeoImage[];
  seller: SeoSeller;
  contactPreference: ContactPreference;
  publishedAt: string | null;
  updatedAt: string | null;
  expiresAt: string | null;
}

/**
 * The 410 body of `GET /api/v1/seo/listings/{ref}` for a once-published listing
 * that is now closed. It is what fe2's `renderGonePage(info)` renders. No seller data.
 */
export interface GoneInfo {
  code: "listing_gone";
  ref: string;
  slug: string;
  status: GoneStatus;
  closedAt: string | null;
  citySlug: string;
  localityUrlSlug: string | null;
  listingType: ListingType;
  propertyType: PropertyType;
  bedrooms: number | null;
}

/**
 * The fields BE2-01 adds to every card summary (`/search`, `/home`, `/similar`,
 * `/search/promoted`, ...). Nullable where the API can omit them for a listing
 * indexed before the backfill; `listingPath()` falls back to the id then.
 */
export interface PropertySummarySeoFields {
  ref: string | null;
  slug: string | null;
  citySlug: string | null;
  localitySlug: string | null;
  localityUrlSlug: string | null;
  sellerType: SellerType | null;
  carpetAreaSqft?: number | null;
}

/** A card summary as the server pages read it. */
export type SeoPropertySummary = PropertySummary & PropertySummarySeoFields;

// -- promoted serving (§3.10) ----------------------------------------------------

export const PROMOTED_SURFACES = [
  "SEARCH_TOP",
  "LOCALITY_TOP",
  "SEARCH_SIDEBAR",
  "SIMILAR_RAIL",
  "ALERT_EMAIL",
  "CITY_HOME_HERO",
  "CITY_HOME_FEATURED",
  "NATIONAL_HOME_HERO",
] as const;
export type PromotedSurface = (typeof PROMOTED_SURFACES)[number];

/** Surfaces the public serve API accepts in `surfaces=`. */
export type ServableSurface = "SEARCH_TOP" | "LOCALITY_TOP" | "SEARCH_SIDEBAR" | "SIMILAR_RAIL";

/** What a promoted home carries so its impression and click can be counted. */
export interface PromotionInfo {
  surface: PromotedSurface;
  position: number;
  creativeSlot: string;
  placementId: string;
  /** Signed `promo` token (§3.0.3). Opaque to the website. */
  impressionToken: string;
}

/** One promoted home from `GET /api/v1/search/promoted`. */
export interface PromotedServeItem extends PromotionInfo {
  listing: SeoPropertySummary;
}

/** `GET /api/v1/search/promoted`. Fails open: every array may be empty. */
export interface PromotedServeResponse {
  context: { citySlug: string | null; localitySlug: string | null; listingType: ListingType | null };
  top: PromotedServeItem[];
  sidebar: PromotedServeItem[];
  rail: PromotedServeItem[];
}

/** `GET /api/v1/search/relaxations?{search params}` (BE2-24). */
export interface Relaxations {
  total: number;
  removeFilters: { param: string; label: string; count: number }[];
  widenBudget: { maxPrice: number; count: number } | null;
  nearbyLocalities: { slug: string; urlSlug: string; name: string; count: number }[];
}

export interface MapCluster {
  lat: number;
  lon: number;
  count: number;
}

export interface MapPin {
  id: string;
  ref: string;
  slug: string;
  lat: number;
  lon: number;
  price: number;
  bedrooms: number | null;
  listingType: ListingType;
}

/** `GET /api/v1/search/map` (BE2-27): clusters when total > 200 or zoom < 13, else pins. */
export type MapResponse =
  | { total: number; clusters: MapCluster[]; pins?: undefined }
  | { total: number; pins: MapPin[]; clusters?: undefined };
