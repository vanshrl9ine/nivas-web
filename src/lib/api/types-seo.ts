/**
 * Wire types for every API shape the website's *server* reads: the SEO detail,
 * resolvers, places, sitemap feeds, buckets, promoted serve items, stats,
 * nearby localities, relaxations and the map. Contracts: backlog §3.1–§3.12.
 *
 * Owned by fe1. Browser-side shapes stay in `types.ts` (fe2). Where a shape is
 * shared (a card's summary fields, promoted serve items), it is defined here
 * once and `types.ts` builds on it, so the two can never drift apart.
 *
 * Nothing here carries personal data: the endpoints these mirror return no
 * seller phone, email, owner id or view count (DEC-01).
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
export const GONE_STATUSES = ["SOLD", "RENTED", "ARCHIVED", "EXPIRED"] as const;
export type GoneStatus = (typeof GONE_STATUSES)[number];

/** Error codes the server pages branch on (problem+json `code`, §3.0.1). */
export type SeoErrorCode =
  | "listing_not_found"
  | "listing_gone"
  | "place_not_found"
  | "city_not_found"
  | "shard_not_found"
  | "invalid_parameter"
  | "result_window_exceeded"
  | "invalid_token";

// -- places (§3.1) -------------------------------------------------------------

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

export interface ResolvedCity {
  slug: string;
  name: string;
  state: string;
  latitude: number;
  longitude: number;
}

export interface ResolvedLocality {
  /** Global key, e.g. "bengaluru-koramangala"; what search filters on. */
  slug: string;
  /** City-relative URL slug, e.g. "koramangala"; what the website puts in paths. */
  urlSlug: string;
  name: string;
  latitude: number;
  longitude: number;
}

/** `GET /api/v1/places/resolve?city=&locality=`: the canonical place. */
export interface PlaceResolveOk {
  state: "OK";
  city: ResolvedCity;
  /** Null when no locality was asked for. */
  locality: ResolvedLocality | null;
}

/** An alias or renamed place: the page answers with a 308 to these slugs. */
export interface PlaceResolveMoved {
  state: "MOVED";
  city: { slug: string };
  locality: { urlSlug: string } | null;
}

export type PlaceResolve = PlaceResolveOk | PlaceResolveMoved;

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

interface ListingResolveBase {
  id: string;
  ref: string;
  slug: string;
  citySlug: string;
  localityUrlSlug: string | null;
  listingType: ListingType;
  propertyType: PropertyType;
  bedrooms: number | null;
}

/** `GET /api/v1/seo/listings/resolve?ref=|id=` (BE1-04); used by the proxy. */
export type ListingResolve =
  | (ListingResolveBase & { state: "LIVE" })
  | (ListingResolveBase & { state: "GONE"; status: GoneStatus; closedAt: string | null });

// -- sitemap feeds (§3.3, §3.4) -------------------------------------------------

/** `GET /api/v1/seo/sitemap/listings`. Empty shards are omitted. */
export interface SitemapListingIndex {
  shardSize: number;
  shards: { shard: number; count: number; lastModified: string }[];
}

export interface SitemapListingItem {
  ref: string;
  slug: string;
  propertyType: PropertyType;
  listingType: ListingType;
  sellerType: SellerType;
  /** Content `updatedAt`, not view activity. */
  lastModified: string;
  /** At most 5. */
  images: string[];
}

/** `GET /api/v1/seo/sitemap/listings/{shard}`. */
export interface SitemapListingShard {
  shard: number;
  items: SitemapListingItem[];
}

/** One group of active listings that share every facet a landing can express. */
export interface SitemapBucket {
  listingType: ListingType;
  propertyType: PropertyType;
  bedrooms: number | null;
  /** Null until the seller type is known (be2, BE2-03): never counts as an owner. */
  sellerType: SellerType | null;
  citySlug: string;
  /** Null: listings with no locality. */
  localitySlug: string | null;
  localityUrlSlug: string | null;
  count: number;
  minPrice: number;
  lastModified: string;
}

/** `GET /api/v1/seo/sitemap/buckets?after=`: 1,000 buckets a page. */
export interface SitemapBucketsPage {
  buckets: SitemapBucket[];
  /** Opaque cursor for the next page; null on the last. */
  after: string | null;
}

// -- search, home, similar (§3.4) ------------------------------------------------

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

/** `facets.localities` bucket on `GET /api/v1/search`. */
export interface LocalityFacetBucket {
  key: string;
  urlSlug: string;
  label: string;
  count: number;
}

export interface SeoPriceStats {
  min: number | null;
  max: number | null;
  avg: number | null;
  median: number | null;
}

export interface SeoPage<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  hasNext: boolean;
}

/** `GET /api/v1/search` as the landing pages read it. */
export interface SeoSearchResponse {
  results: SeoPage<SeoPropertySummary>;
  facets: Record<string, { key: string; label: string; count: number; urlSlug?: string }[]> & {
    localities?: LocalityFacetBucket[];
  };
  priceStats: SeoPriceStats | null;
  tookMillis: number;
}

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

/** A home rail item on `/home` and `/home/{city}`; promoted items carry `promotion`. */
export type SeoHomeListing = SeoPropertySummary & { promotion?: PromotionInfo | null };

export interface SeoHomeSection {
  /** "takeover", "hero", "featured", "trending", "recent" or "also-here". */
  id: string;
  title: string;
  kind: "PROMOTED" | "ORGANIC";
  listings: SeoHomeListing[];
}

/** `GET /api/v1/home` and `GET /api/v1/home/{citySlug}` (BE2-02). */
export interface SeoHomePage {
  /** Null for the all-India page. */
  city: { slug: string; name: string } | null;
  takeover: boolean;
  sections: SeoHomeSection[];
}

// -- discovery (§3.12) -----------------------------------------------------------

/** `GET /api/v1/search/stats?citySlug=&localitySlug=` (BE2-23). */
export interface SearchStats {
  /** IST date the numbers are as of. */
  asOf: string;
  live: { rent: number; sale: number };
  /** Rows only for BHKs with ≥ 3 listings. */
  medianRentByBhk: { bedrooms: number; median: number; count: number }[];
  /** Null with fewer than 3 sale listings. */
  salePrice: { min: number; max: number; count: number } | null;
  typeMix: { propertyType: PropertyType; count: number }[];
  ownerListings: { rent: number; sale: number };
}

/** `GET /api/v1/search/nearby-localities?localitySlug=&size=` item. */
export interface NearbyLocality {
  slug: string;
  urlSlug: string;
  name: string;
  distanceKm: number;
  liveListings: number;
  medianRent2Bhk: number | null;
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

// -- promotion clicks (§3.11), used by `/r/[token]` --------------------------------

export type PromotionClickResult =
  | { state: "LIVE"; ref: string; slug: string; citySlug: string }
  | { state: "GONE"; citySlug: string };
