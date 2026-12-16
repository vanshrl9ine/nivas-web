/**
 * Wire types, mirrored from the backend services' DTOs.
 *
 * Hand-written rather than generated. The API publishes an OpenAPI document at
 * /v3/api-docs, so these could be generated — but that couples the frontend build
 * to a running backend, and the surface is small enough that drift is caught the
 * first time a page renders. If this grew, generation would be the right call.
 */

// -- enums (mirror the Java enums exactly; the API sends the constant name) ---

export const ROLES = ["SEEKER", "OWNER", "AGENT", "ADMIN"] as const;
export type Role = (typeof ROLES)[number];

export const LISTING_TYPES = ["SALE", "RENT"] as const;
export type ListingType = (typeof LISTING_TYPES)[number];

export const PROPERTY_TYPES = [
  "APARTMENT",
  "INDEPENDENT_HOUSE",
  "VILLA",
  "PLOT",
  "STUDIO",
  "PENTHOUSE",
  "OFFICE",
  "SHOP",
] as const;
export type PropertyType = (typeof PROPERTY_TYPES)[number];

export const PROPERTY_STATUSES = [
  "DRAFT",
  "PENDING_REVIEW",
  "ACTIVE",
  "SOLD",
  "RENTED",
  "ARCHIVED",
  "EXPIRED",
] as const;
export type PropertyStatus = (typeof PROPERTY_STATUSES)[number];

export const POSSESSION_STATUSES = ["READY_TO_MOVE", "UNDER_CONSTRUCTION", "NEW_LAUNCH"] as const;
export type PossessionStatus = (typeof POSSESSION_STATUSES)[number];

/** Who a landlord will rent to. Rentals only; the API drops it on a sale listing. */
export const TENANT_PREFERENCES = ["ANY", "FAMILY", "BACHELORS", "COMPANY"] as const;
export type TenantPreference = (typeof TENANT_PREFERENCES)[number];

export const FACINGS = [
  "NORTH",
  "NORTH_EAST",
  "EAST",
  "SOUTH_EAST",
  "SOUTH",
  "SOUTH_WEST",
  "WEST",
  "NORTH_WEST",
] as const;
export type Facing = (typeof FACINGS)[number];

export const FURNISHINGS = ["UNFURNISHED", "SEMI_FURNISHED", "FULLY_FURNISHED"] as const;
export type Furnishing = (typeof FURNISHINGS)[number];

export const AMENITIES = [
  "PARKING",
  "LIFT",
  "POWER_BACKUP",
  "SECURITY",
  "GYM",
  "SWIMMING_POOL",
  "CLUBHOUSE",
  "PARK",
  "GAS_PIPELINE",
  "WATER_SUPPLY_24X7",
  "RAIN_WATER_HARVESTING",
  "VASTU_COMPLIANT",
  "PET_FRIENDLY",
  "WHEELCHAIR_ACCESSIBLE",
  "GATED_COMMUNITY",
] as const;
export type Amenity = (typeof AMENITIES)[number];

export const LEAD_STATUSES = ["NEW", "CONTACTED", "QUALIFIED", "CLOSED", "SPAM"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const ALERT_FREQUENCIES = ["NONE", "INSTANT", "DAILY", "WEEKLY"] as const;
export type AlertFrequency = (typeof ALERT_FREQUENCIES)[number];

/**
 * §3.15 (BE3-10): alert frequencies once engagement-service ships alert emails.
 * OFF replaces NONE. FE2-15 moves the saved-search screens onto this list.
 */
export const SAVED_SEARCH_FREQUENCIES = ["INSTANT", "DAILY", "WEEKLY", "OFF"] as const;
export type SavedSearchFrequency = (typeof SAVED_SEARCH_FREQUENCIES)[number];

/** Who is selling: an owner, or an agent or broker (from the account's role). */
export const SELLER_TYPES = ["OWNER", "AGENT"] as const;
export type SellerType = (typeof SELLER_TYPES)[number];

/** Whether the street address is public, or shown only in a contact reveal (F-27). */
export const ADDRESS_VISIBILITIES = ["PUBLIC", "PRIVATE"] as const;
export type AddressVisibility = (typeof ADDRESS_VISIBILITIES)[number];

/** ENQUIRY_ONLY sellers never have their number revealed (F-46). */
export const CONTACT_PREFERENCES = ["PHONE_AND_ENQUIRY", "ENQUIRY_ONLY"] as const;
export type ContactPreference = (typeof CONTACT_PREFERENCES)[number];

export const SORT_OPTIONS = [
  "RELEVANCE",
  "PRICE_ASC",
  "PRICE_DESC",
  "AREA_DESC",
  "NEWEST",
  "DISTANCE",
] as const;
export type SortOption = (typeof SORT_OPTIONS)[number];

// -- envelopes ---------------------------------------------------------------

export interface PageResponse<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  hasNext: boolean;
}

/**
 * RFC 9457 problem detail, as returned by GlobalExceptionHandler.
 * `code` is the stable machine-readable field; `detail` is for humans.
 */
export interface ProblemDetail {
  type?: string;
  title?: string;
  status: number;
  detail?: string;
  code?: string;
  timestamp?: string;
  errors?: FieldError[];
  /** Only on `422 publish_warning` (§3.2): resubmit with `confirmWarnings`. */
  warnings?: PublishWarning[];
}

/** One field's problem. `code` is stable (`unknown_city`, `media_not_ready`, ...). */
export interface FieldError {
  field: string;
  code?: string;
  message: string;
}

// -- auth --------------------------------------------------------------------

export interface UserResponse {
  id: string;
  /** Null for an account created by phone sign-in, which never gave one. */
  email: string | null;
  fullName: string | null;
  phone: string | null;
  role: Role;
  emailVerified: boolean;
  phoneVerified: boolean;
  createdAt: string | null;
  // §3.7 additions (BE3-16); optional until identity-service sends them.
  /** False for a phone-only account that never set one. */
  hasPassword?: boolean;
  sellerType?: SellerType | null;
  agencyName?: string | null;
  agentReraNumber?: string | null;
  agentReraState?: string | null;
}

export interface TokenResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  expiresInSeconds: number;
  user: UserResponse;
}

export interface RegisterRequest {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
  role?: Role;
}

export interface LoginRequest {
  email: string;
  password: string;
}

/** The same body whether or not the number has an account. */
export interface OtpRequestedResponse {
  /** Masked, e.g. "+91******3210". */
  phone: string;
  resendAfterSeconds: number;
  expiresInSeconds: number;
}

export interface OtpVerifyRequest {
  phone: string;
  code: string;
  /** Used only when this sign-in creates the account. */
  fullName?: string;
  role?: Role;
}

// -- catalog -----------------------------------------------------------------

export interface LocalityResponse {
  id: string;
  slug: string;
  name: string;
  city: string;
  state: string;
  /** Centroid, used to centre a map and to prefill a new listing's coordinates. */
  latitude: number | null;
  longitude: number | null;
  /** The locality's part of a URL ("koramangala"); `slug` is the global one ("bengaluru-koramangala"). */
  urlSlug?: string;
}

export interface ImageResponse {
  id: string;
  url: string;
  caption: string | null;
  position: number;
  width: number | null;
  height: number | null;
  /** 1200x630 share image; only for photos uploaded to our media host. */
  og?: string | null;
}

/** An enquiry the signed-in user sent. No status, on purpose: that is the seller's CRM. */
export interface SentEnquiry {
  id: string;
  propertyId: string;
  propertyTitle: string;
  message: string | null;
  createdAt: string;
}

/**
 * The seller as the public sees them (§3.2): no id, phone or email, ever.
 * Agency and RERA fields are set only for agents.
 */
export interface PublicSeller {
  /** First name and last initial ("Priya S."), or "Owner"/"Agent". */
  displayName: string;
  type: SellerType;
  phoneVerified: boolean;
  agencyName: string | null;
  reraNumber: string | null;
  reraState: string | null;
}

/** @deprecated Removed from public payloads by BE1-05; use `PublicSeller`. */
export interface OwnerResponse {
  id: string;
  fullName: string | null;
  phone: string | null;
}

export interface PropertyDetailResponse {
  id: string;
  /** Eight-character public id; the URL is `/properties/{slug}-{ref}`. */
  ref: string;
  /** Computed from the listing's fields, never from its title. */
  slug: string;
  citySlug: string;
  localityUrlSlug: string | null;
  title: string;
  description: string | null;
  listingType: ListingType;
  propertyType: PropertyType;
  status: PropertyStatus;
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
  locality: LocalityResponse | null;
  addressLine: string | null;
  city: string;
  state: string;
  pincode: string | null;
  latitude: number | null;
  longitude: number | null;
  reraId: string | null;
  possessionStatus: PossessionStatus | null;
  tenantPreference: TenantPreference | null;
  facing: Facing | null;
  verified: boolean;
  viewCount: number;
  amenities: Amenity[];
  images: ImageResponse[];
  seller: PublicSeller;
  /** PRIVATE: `addressLine` is null and coordinates are rounded (F-27). */
  addressVisibility?: AddressVisibility;
  contactPreference?: ContactPreference;
  /** Only on the owner's own view (`/manage`). */
  conquestOptOut?: boolean;
  /** @deprecated Dropped from the public detail by BE1-05 (DEC-01). */
  owner?: OwnerResponse;
  publishedAt: string | null;
  /** When a live listing drops out of search unless refreshed. Null until first published. */
  expiresAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface OwnerListingResponse {
  id: string;
  ref: string;
  slug: string;
  citySlug: string;
  title: string;
  status: PropertyStatus;
  listingType: ListingType;
  propertyType: PropertyType;
  price: number;
  city: string;
  viewCount: number;
  imageCount: number;
  publishedAt: string | null;
  expiresAt: string | null;
  /** Why it was taken down (SOLD_ELSEWHERE, EXPIRED, ...); free-form, at most 32 characters. */
  closedReason: string | null;
  updatedAt: string | null;
}

export interface StatusChangeRequest {
  status: PropertyStatus;
  /** Only meaningful for closing transitions; at most 32 characters. */
  reason?: string | null;
}

export interface QualityTip {
  code: string;
  advice: string;
  /** How much the score rises if this is done. */
  points: number;
}

export interface ListingQuality {
  /** 0 to 100. */
  score: number;
  /** Highest-value fix first. */
  tips: QualityTip[];
}

/** Exactly one of `mediaId` (an uploaded photo) or `url` (a pasted link). */
export interface ImagePayload {
  mediaId?: string;
  url?: string;
  caption?: string | null;
  width?: number | null;
  height?: number | null;
}

export interface UpsertPropertyRequest {
  title: string;
  description?: string | null;
  listingType: ListingType;
  propertyType: PropertyType;
  price: number;
  maintenanceMonthly?: number | null;
  securityDeposit?: number | null;
  priceNegotiable: boolean;
  availableFrom?: string | null;
  bedrooms?: number | null;
  bathrooms?: number | null;
  balconies?: number | null;
  furnishing?: Furnishing | null;
  carpetAreaSqft?: number | null;
  builtUpAreaSqft?: number | null;
  floorNumber?: number | null;
  totalFloors?: number | null;
  ageYears?: number | null;
  localityId?: string | null;
  addressLine?: string | null;
  city: string;
  state: string;
  pincode?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  reraId?: string | null;
  /** The API defaults this to READY_TO_MOVE when absent. */
  possessionStatus?: PossessionStatus | null;
  tenantPreference?: TenantPreference | null;
  facing?: Facing | null;
  amenities?: Amenity[];
  /** At most 20. */
  images?: ImagePayload[];
  /** Defaults: PRIVATE for an owner, PUBLIC for an agent. */
  addressVisibility?: AddressVisibility;
  contactPreference?: ContactPreference;
  /** Keep competitors' promoted homes off this listing's page (F-46). */
  conquestOptOut?: boolean;
  /** Publish despite these warnings, after a `422 publish_warning`. */
  confirmWarnings?: PublishWarningCode[];
  /** For the server-side `listing_published` event (F-36). No personal data. */
  analytics?: { gaClientId?: string };
}

/** Field error codes on listing create and update (§3.2). */
export const LISTING_FIELD_ERROR_CODES = [
  "unknown_city",
  "pincode_city_mismatch",
  "media_not_ready",
  "media_not_owned",
  "too_many_images",
  "image_host_not_allowed",
  "project_rera_required",
  "contact_details_in_text",
  "duplicate_own_listing",
] as const;
export type ListingFieldErrorCode = (typeof LISTING_FIELD_ERROR_CODES)[number];

export type PublishWarningCode = "PRICE_OUTLIER";

export interface PublishWarning {
  code: PublishWarningCode;
  /** The local median the price was compared with, in rupees. */
  median?: number;
}

/**
 * The 410 body for a listing that was published and is now closed (§3.2).
 * Also `GoneInfo`, what the gone page is rendered from. No seller data.
 */
export interface ListingGoneResponse {
  code: "listing_gone";
  ref: string;
  slug: string;
  status: Extract<PropertyStatus, "SOLD" | "RENTED" | "ARCHIVED" | "EXPIRED">;
  closedAt: string | null;
  citySlug: string;
  localityUrlSlug: string | null;
  listingType: ListingType;
  propertyType: PropertyType;
  bedrooms: number | null;
}

/** GET /properties/{id}/viewer: is the signed-in user this listing's seller? */
export interface ViewerResponse {
  own: boolean;
}

// -- search ------------------------------------------------------------------

export interface PropertySummary {
  id: string;
  ref: string;
  slug: string;
  citySlug: string;
  /** Global locality slug ("bengaluru-koramangala"). */
  localitySlug: string | null;
  /** The locality's URL part ("koramangala"). */
  localityUrlSlug: string | null;
  sellerType: SellerType;
  title: string;
  listingType: ListingType;
  propertyType: PropertyType;
  price: number;
  pricePerSqft: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  areaSqft: number | null;
  furnishing: Furnishing | null;
  localityName: string | null;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  verified: boolean | null;
  possessionStatus: PossessionStatus | null;
  /** How far below its 90-day peak this is priced; zero when it has not come down. */
  priceDropPercent: number | null;
  imageCount: number | null;
  coverImageUrl: string | null;
  viewCount: number | null;
  publishedAt: string | null;
  /** Only present when the search supplied a point and sorted by distance. */
  distanceKm: number | null;
  score: number | null;
  /** Only on paid items of the home pages (§3.4). */
  promotion?: PromotionInfo;
}

export interface FacetBucket {
  key: string;
  label: string;
  count: number;
  /** On `localities` buckets: the locality's URL part. */
  urlSlug?: string;
}

export interface PriceStats {
  min: number | null;
  max: number | null;
  avg: number | null;
  median?: number | null;
}

export interface SearchResponse {
  results: PageResponse<PropertySummary>;
  /** Facet name to buckets, e.g. propertyType -> [APARTMENT (42), VILLA (7)]. */
  facets: Record<string, FacetBucket[]>;
  priceStats: PriceStats | null;
  tookMillis: number;
}

/**
 * Mirrors the backend SearchRequest. Every field is optional because the
 * endpoint binds from query parameters and treats absent as "no constraint".
 */
export interface SearchCriteria {
  q?: string;
  city?: string;
  localitySlugs?: string[];
  listingType?: ListingType;
  propertyTypes?: PropertyType[];
  minPrice?: number;
  maxPrice?: number;
  bedrooms?: number[];
  minAreaSqft?: number;
  maxAreaSqft?: number;
  furnishing?: Furnishing[];
  amenities?: Amenity[];
  verifiedOnly?: boolean;
  /** OWNER: "Owner only (no brokerage)" (F-19). */
  sellerType?: SellerType;
  publishedAfter?: string;
  lat?: number;
  lon?: number;
  radiusKm?: number;
  topLeftLat?: number;
  topLeftLon?: number;
  bottomRightLat?: number;
  bottomRightLon?: number;
  /** `lat,lon;lat,lon;...`, at most 20 vertices (F-37). */
  polygon?: string;
  sort?: SortOption;
  page?: number;
  size?: number;
}

// -- leads -------------------------------------------------------------------

export interface CreateLeadRequest {
  name: string;
  email: string;
  phone: string;
  message?: string | null;
  source?: string | null;
  /** From a promoted click within 30 minutes (lead attribution, §3.11). */
  promotionToken?: string;
  /** The code sent to `phone`, when verified enquiries are on (F-28). */
  otpCode?: string;
  /** From an earlier verified enquiry on this browser; skips the code. */
  verificationToken?: string;
}

export interface LeadAcceptedResponse {
  id: string;
  status: LeadStatus;
  createdAt: string;
  /** True for a repeat inside the dedupe window: appended to the first lead. */
  deduplicated?: boolean;
  /** Keep (30 days) and send with the next enquiry to skip the code. */
  verificationToken?: string;
}

export interface LeadResponse {
  id: string;
  propertyId: string;
  propertyTitle: string;
  name: string;
  email: string;
  phone: string;
  message: string | null;
  status: LeadStatus;
  source: string;
  /** Whether the enquirer's number was verified by a code (F-28). */
  phoneVerified?: boolean;
  createdAt: string;
  /** Set the first time the owner acts on it: a status change out of NEW, or a note. */
  firstRespondedAt: string | null;
  followUpAt: string | null;
}

export interface LeadNote {
  id: string;
  leadId: string;
  body: string;
  createdAt: string;
}

/** One listing's figures in the seller analytics overview. */
export interface ListingPerformance {
  propertyId: string;
  title: string;
  status: PropertyStatus;
  city: string;
  price: number;
  views: number;
  leads: number;
  /** Null when the listing has no views yet. */
  conversionPer100Views: number | null;
  verified: boolean;
}

/** GET /api/v1/analytics/overview: the seller's portfolio over `days`. */
export interface PortfolioOverview {
  activeListings: number;
  draftListings: number;
  totalViews: number;
  viewsInPeriod: number;
  viewsInPreviousPeriod: number;
  /** Null when the previous period had none to compare against. */
  viewsChangePercent: number | null;
  leadsInPeriod: number;
  leadsInPreviousPeriod: number;
  leadsChangePercent: number | null;
  /** Enquiries per hundred views; null with no views in the period. */
  conversionPer100Views: number | null;
  viewSeries: { day: string; views: number; leads: number }[];
  topListings: ListingPerformance[];
  needsAttention: ListingPerformance[];
}

export interface LeadStats {
  /** The period every other figure covers. */
  windowDays: number;
  total: number;
  newCount: number;
  responded: number;
  responseRatePercent: number;
  /** Null when nothing has been answered yet. */
  medianFirstResponseMinutes: number | null;
}

// -- saved searches ----------------------------------------------------------

export interface SavedSearchResponse {
  id: string;
  name: string;
  criteria: SearchCriteria;
  alertFrequency: AlertFrequency;
  lastAlertedAt: string | null;
  createdAt: string;
  newMatchCount: number;
  /** §3.15 (BE3-10). */
  channels?: AlertChannels;
}

export interface UpsertSavedSearchRequest {
  name: string;
  criteria: SearchCriteria;
  alertFrequency?: AlertFrequency | SavedSearchFrequency;
  channels?: AlertChannels;
}

export interface AlertChannels {
  email: boolean;
  inApp: boolean;
}

/** GET /saved-searches/unsubscribe/preview: what the email's link would turn off. */
export interface UnsubscribePreview {
  searchName: string;
  scopes: UnsubscribeScope[];
}

export type UnsubscribeScope = "SEARCH" | "ALL";

// -- notifications -----------------------------------------------------------

export interface NotificationItem {
  id: string;
  template: string;
  title: string;
  body: string;
  /** Where tapping it should go, if anywhere. Untrusted: see safeInternalHref. */
  link: string | null;
  createdAt: string;
  /** Null while unread. */
  readAt: string | null;
  /** A sponsored home in a saved-search alert (F-07); labelled "Promoted" wherever shown. */
  promotion?: NotificationPromotion | null;
}

export interface NotificationPromotion {
  surface: "ALERT_EMAIL";
  /** "alert_inapp_1". */
  creativeSlot: string;
  impressionToken: string;
  listing: {
    id: string;
    ref: string;
    slug: string;
    title: string;
    price: number;
    bedrooms: number | null;
    localityName: string | null;
    city: string | null;
    coverImageUrl: string | null;
  };
}

export interface UnreadCountResponse {
  count: number;
}

// -- billing -----------------------------------------------------------------

export const PACKAGE_TYPES = ["LISTING", "BOOST", "AUDIENCE_MAXIMIZER"] as const;
export type PackageType = (typeof PACKAGE_TYPES)[number];

export const ORDER_STATUSES = [
  "CREATED",
  "PENDING",
  "PAID",
  "FAILED",
  "EXPIRED",
  "CANCELLED",
  "REFUND_DUE",
  "REFUNDED",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/**
 * Money arrives twice: paise (authoritative, used in further calls) and rupees
 * (for display). The rupee field is what gets shown, so the client never
 * divides by 100 itself where the server already did.
 */
export interface PackageResponse {
  id: string;
  code: string;
  name: string;
  description: string | null;
  packageType: PackageType;
  pricePaise: number;
  priceRupees: number;
  currency: string;
  durationDays: number;
  listingQuota: number | null;
  autoVerify: boolean;
  slotsPerSurface: Record<string, number>;
  /** Null unless the request named a scope. */
  freeSlots: Record<string, number> | null;
  // §3.14 additions (BE2-14, BE2-20).
  /** Rupees. */
  price?: number;
  surfaces?: PlacementSurface[];
  /** With `listingId`: whether that listing can take this package. */
  eligible?: boolean;
  ineligibleReason?: PackageIneligibleReason | null;
  preview?: PackagePreview[];
}

export type PackageIneligibleReason = "listing_not_active" | "not_your_listing" | "sold_out";

export interface PackagePreview {
  surface: PlacementSurface;
  scopeKey: string;
  scopeName: string;
  capacity: number;
  freeSlots: number;
  /** A sentence for the seller: where the listing will appear. */
  text: string;
}

export interface CheckoutRequest {
  packageCode: string;
  /** Required for BOOST and AUDIENCE_MAXIMIZER; ignored otherwise. */
  propertyId?: string | null;
  city?: string | null;
  couponCode?: string | null;
  buyerState?: string | null;
  /** §3.14: the listing a boost is for; the scope comes from the listing, never the client. */
  listingId?: string | null;
  analytics?: { gaClientId?: string };
}

export interface CheckoutResponse {
  orderId: string;
  gatewayOrderId: string;
  publicKey: string;
  amountPaise: number;
  currency: string;
  packageCode: string;
  packageName: string;
  listPricePaise: number;
  discountPaise: number;
  couponCode: string | null;
  // §3.14 additions (BE2-19).
  status?: OrderStatus;
  /** Rupees. */
  amount?: number;
  expiresAt?: string;
  gateway?: CheckoutGateway;
}

/** What the browser needs to open the payment gateway's checkout. */
export interface CheckoutGateway {
  name: "razorpay" | "mock";
  keyId: string;
  gatewayOrderId: string;
  amountPaise: number;
  currency: string;
}

export interface OrderResponse {
  id: string;
  packageCode: string;
  packageName: string;
  status: OrderStatus;
  amountPaise: number;
  amountRupees: number;
  currency: string;
  propertyId: string | null;
  city: string | null;
  failureReason: string | null;
  paidAt: string | null;
  createdAt: string;
  listPricePaise: number;
  discountPaise: number;
  couponCode: string | null;
  refundedAt: string | null;
  // §3.14 additions (BE2-19, BE2-18, BE2-21).
  expiresAt?: string | null;
  placements?: OrderPlacement[];
  creditNotes?: CreditNote[];
  invoice?: OrderInvoiceSummary | null;
}

/** Prices are GST-inclusive: taxable + cgst + sgst + igst == total, to the paisa. */
export interface InvoiceResponse {
  invoiceNumber: string;
  financialYear: string;
  issuedAt: string;
  orderId: string;
  packageCode: string;
  packageName: string;
  currency: string;
  listPricePaise: number;
  discountPaise: number;
  couponCode: string | null;
  totalPaise: number;
  totalRupees: number;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  gstRatePercent: number;
  supplyType: string;
  sellerState: string;
  placeOfSupply: string;
}

export interface EntitlementsResponse {
  packageCode: string;
  packageName: string;
  /** Null for the free plan, which does not lapse. */
  expiresAt: string | null;
  listingsAllowed: number;
  listingsUsed: number;
  listingsRemaining: number;
  autoVerify: boolean;
}

// -- shortlist and recently viewed -------------------------------------------

/**
 * A listing as a card in engagement-service. Field names match PropertySummary;
 * a listing that has gone off the market stays, with `available: false`, and
 * one the service has never seen comes back with only its id.
 */
export interface ListingCard {
  id: string;
  /** Null when the service has no snapshot of the listing yet. */
  status: PropertyStatus | null;
  available: boolean;
  title: string | null;
  listingType: ListingType | null;
  propertyType: PropertyType | null;
  price: number | null;
  pricePerSqft: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  areaSqft: number | null;
  furnishing: Furnishing | null;
  localityName: string | null;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  verified: boolean | null;
  possessionStatus: PossessionStatus | null;
  priceDropPercent: number | null;
  imageCount: number | null;
  coverImageUrl: string | null;
  viewCount: number | null;
  publishedAt: string | null;
}

export interface SavedListing {
  listing: ListingCard;
  note: string | null;
  savedAt: string;
}

// -- home pages --------------------------------------------------------------

export type HomeSectionKind = "PROMOTED" | "ORGANIC";

/**
 * One rail on a home page. PROMOTED sections are paid placements and must be
 * labelled as such wherever they render.
 */
export interface HomeSection {
  /** "takeover", "hero", "featured", "trending", "recent" or "also-here". */
  id: string;
  title: string;
  kind: HomeSectionKind;
  listings: PropertySummary[];
}

/**
 * A home page as the server lays it out. Which sections exist is a server
 * decision: a city that one advertiser has taken over comes back as a takeover
 * plus a short organic rail, and nothing else.
 */
export interface HomePageResponse {
  /** Null for the all-India page. */
  city: { slug: string; name: string } | null;
  /** True when one advertiser holds every hero slot for the city. */
  takeover: boolean;
  sections: HomeSection[];
}

// -- places (§3.1) ------------------------------------------------------------

export interface CityResponse {
  slug: string;
  name: string;
  state: string;
  latitude: number;
  longitude: number;
  active: boolean;
  /** First three digits of the city's pincodes; empty until BE1-17. */
  pincodePrefixes: string[];
}

/** GET /localities/suggest (BE1-17); latitude and longitude are the centroid. */
export interface LocalitySuggestion {
  slug: string;
  urlSlug: string;
  name: string;
  latitude: number | null;
  longitude: number | null;
}

// -- contact reveal (§3.5) ----------------------------------------------------

export interface ContactRevealRequest {
  promotionToken?: string;
}

/** Private: never logged, never sent to analytics, never cached. */
export interface ContactRevealResponse {
  /** E.164, for `tel:`. */
  phone: string;
  displayPhone: string;
  whatsappUrl: string;
  seller: { displayName: string; type: SellerType };
  /** Only when the listing hides its address publicly. */
  address: { line: string; pincode: string | null } | null;
  revealedAt: string;
}

export const CONTACT_REVEAL_ERROR_CODES = [
  "unauthenticated",
  "phone_verification_required",
  "seller_enquiries_only",
  "listing_not_found",
  "own_listing",
  "rate_limited",
  "temporarily_unavailable",
] as const;
export type ContactRevealErrorCode = (typeof CONTACT_REVEAL_ERROR_CODES)[number];

// -- leads: counts, verified enquiries, my enquiries (§3.6) -------------------

/** Listing id to its enquiry counts; ids the caller does not own are left out. */
export type LeadCounts = Record<string, { total: number; new: number }>;

export interface LeadOtpResponse {
  resendAfterSeconds: number;
}

export type EnquiryType = "ENQUIRY" | "CONTACT_REVEAL";

/** GET /me/enquiries (BE3-14): enquiries and phone reveals, newest first. */
export interface MyEnquiry {
  id: string;
  type: EnquiryType;
  createdAt: string;
  message: string | null;
  listing: {
    id: string;
    ref: string;
    slug: string;
    title: string;
    /** False once the listing is closed: shown without a link. */
    live: boolean;
    city: string | null;
    localityName: string | null;
    price: number;
    coverImageUrl: string | null;
  };
  /** Only from this user's own reveals. */
  revealedPhone: string | null;
}

export type LeadSource = "ENQUIRY" | "CONTACT_REVEAL";

// -- identity (§3.7) ----------------------------------------------------------

export type OtpChannel = "SMS" | "WHATSAPP";

/** Exactly one of `email` or `phone`. Always answered 202. */
export type ForgotPasswordRequest = { email: string } | { phone: string };

export type ResetPasswordRequest =
  | { token: string; newPassword: string }
  | { phone: string; code: string; newPassword: string };

export interface UpdateProfileRequest {
  fullName?: string;
  sellerType?: SellerType;
  agencyName?: string | null;
  agentReraNumber?: string | null;
  agentReraState?: string | null;
}

export interface ChangePasswordRequest {
  /** Not needed by an account that has no password yet. */
  currentPassword?: string;
  newPassword: string;
}

export interface DeleteAccountRequest {
  confirm: "DELETE";
  currentPassword?: string;
}

export interface SellerTypeChangeRequest {
  sellerType: SellerType;
  reason: string;
}

// -- promoted placements (§3.10, §3.11) ---------------------------------------

/** Every placement surface the monetization catalogue knows. */
export const PLACEMENT_SURFACES = [
  "SEARCH_TOP",
  "LOCALITY_TOP",
  "SEARCH_SIDEBAR",
  "SIMILAR_RAIL",
  "ALERT_EMAIL",
  "CITY_HOME_HERO",
  "CITY_HOME_FEATURED",
  "NATIONAL_HOME_HERO",
] as const;
export type PlacementSurface = (typeof PLACEMENT_SURFACES)[number];

/** The surfaces `GET /search/promoted` serves. */
export const SERVABLE_SURFACES = [
  "SEARCH_TOP",
  "LOCALITY_TOP",
  "SEARCH_SIDEBAR",
  "SIMILAR_RAIL",
] as const satisfies readonly PlacementSurface[];
export type ServableSurface = (typeof SERVABLE_SURFACES)[number];

/** What makes a card a paid placement, and the signed token that counts it. */
export interface PromotionInfo {
  surface: PlacementSurface;
  /** 1-based, in the order the slot shows it. */
  position: number;
  /** `{surface_lower}_{position}`, e.g. "search_top_1". */
  creativeSlot: string;
  placementId: string;
  impressionToken: string;
}

/** One promoted card from the serve API. */
export interface PromotedItem extends PromotionInfo {
  listing: PropertySummary;
}

/** GET /search/promoted. Empty arrays when nothing matches or serving fails open. */
export interface PromotedResponse {
  context: {
    citySlug: string | null;
    localitySlug: string | null;
    listingType: ListingType | null;
  };
  top: PromotedItem[];
  sidebar: PromotedItem[];
  rail: PromotedItem[];
}

/**
 * The serve query: every search parameter (same validation), the surfaces
 * wanted, and for SIMILAR_RAIL the listing being viewed. Sort and paging are
 * ignored by the server.
 */
export interface PromotedParams extends Omit<SearchCriteria, "sort" | "page" | "size"> {
  surfaces: ServableSurface[];
  /** Listing id; required with SIMILAR_RAIL, which cannot be mixed with others. */
  forListing?: string;
}

export type PromotionEventType = "IMPRESSION" | "CLICK";

/** POST /analytics/promotion-events; at most 10 events. */
export interface PromotionEventsRequest {
  /** A random UUID v4 per page view; the server de-duplicates on it. */
  pageViewId: string;
  events: { token: string; type: PromotionEventType }[];
}

// -- search discovery (§3.12) -------------------------------------------------

export interface SearchRelaxations {
  total: number;
  removeFilters: { param: string; label: string; count: number }[];
  widenBudget: { maxPrice: number; count: number } | null;
  nearbyLocalities: { slug: string; urlSlug: string; name: string; count: number }[];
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

/** Clusters above 200 results or below zoom 13, pins otherwise. */
export type SearchMapResponse =
  | { total: number; clusters: { lat: number; lon: number; count: number }[]; pins?: never }
  | { total: number; pins: MapPin[]; clusters?: never };

export interface MapQuery extends Omit<SearchCriteria, "sort" | "page" | "size"> {
  /** `minLon,minLat,maxLon,maxLat`. */
  bbox: string;
  zoom: number;
}

// -- media uploads (§3.13) ----------------------------------------------------

export interface MediaConfig {
  /** False: the listing form keeps pasted image links. */
  enabled: boolean;
  maxBytes: number;
  minWidth: number;
  minHeight: number;
  maxPerListing: number;
  types: string[];
}

export interface CreateUploadRequest {
  contentType: string;
  sizeBytes: number;
}

/** A presigned PUT, valid for five minutes. */
export interface UploadTicket {
  uploadId: string;
  upload: { method: "PUT"; url: string; headers: Record<string, string> };
  expiresAt: string;
}

export type UploadStatus = "PENDING" | "QUEUED" | "READY" | "REJECTED";

export type UploadRejection = "unsupported_type" | "too_small" | "too_many_pixels" | "corrupt";

export interface UploadStatusResponse {
  status: UploadStatus;
  reason: UploadRejection | null;
  width: number | null;
  height: number | null;
  /** Set once READY. */
  image: {
    url: string;
    srcset: Record<"320" | "640" | "1024" | "1600", string>;
    og: string;
  } | null;
}

export const MEDIA_ERROR_CODES = [
  "unsupported_type",
  "file_too_large",
  "upload_quota",
  "uploads_disabled",
  "upload_missing",
] as const;
export type MediaErrorCode = (typeof MEDIA_ERROR_CODES)[number];

// -- reports and moderation (§3.13) -------------------------------------------

export const REPORT_REASONS = [
  "ALREADY_GONE",
  "WRONG_PRICE",
  "WRONG_PHOTOS_OR_LOCATION",
  "AGENT_AS_OWNER",
  "FRAUD_ADVANCE_PAYMENT",
  "OFFENSIVE",
  "OTHER",
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export interface ReportListingRequest {
  reason: ReportReason;
  /** At most 500 characters. Never sent to analytics. */
  details?: string;
  /** A random UUID kept in this browser, so a repeat is recognised signed out. */
  reporterId?: string;
}

export type ModerationQueueType = "REPORTS" | "NEW_SELLERS" | "AUTO_FLAGGED";

export interface ModerationQueueItem {
  listing: { id: string; ref: string; title: string; status: PropertyStatus; city: string };
  openReports: number;
  reasons: { reason: ReportReason; count: number }[];
  oldestReportAt: string | null;
  acknowledgedAt: string | null;
  overdue: boolean;
  flags: { code: string; detail: string | null }[];
  dueBy: { ack24h: string | null; resolve15d: string | null };
}

export const TAKEDOWN_REASONS = [
  "FRAUD",
  "MISLEADING",
  "DUPLICATE",
  "PROHIBITED_CONTENT",
  "AGENT_AS_OWNER",
  "LEGAL_REQUEST",
  "OTHER",
] as const;
export type TakedownReason = (typeof TAKEDOWN_REASONS)[number];

export interface TakedownRequest {
  reasonCode: TakedownReason;
  note: string;
}

export interface ListingReport {
  id: string;
  listingId: string;
  reason: ReportReason;
  details: string | null;
  status: string;
  createdAt: string;
}

export interface ModerationAuditEntry {
  at: string;
  adminId: string;
  action: string;
  reasonCode: string | null;
  note: string | null;
}

// -- orders, delivery, boosts, billing details (§3.14) ------------------------

export type PlacementStatus = "LIVE" | "ENDED" | "RELEASED" | "MOVED";

export interface OrderPlacement {
  placementId: string;
  surface: PlacementSurface;
  scopeKey: string;
  scopeName: string;
  startsOn: string;
  endsOn: string;
  status: PlacementStatus;
}

export interface CreditNote {
  number: string;
  amount: number;
  issuedAt: string;
  reason: string | null;
}

export interface OrderInvoiceSummary {
  number: string;
  gstin: string | null;
  placeOfSupply: string;
  taxLines: { label: string; ratePercent: number; amount: number }[];
}

export interface ConfirmPaymentRequest {
  gatewayOrderId: string;
  gatewayPaymentId: string;
  signature: string;
}

export interface DeliveryDay {
  /** IST calendar day. */
  day: string;
  impressions: number;
  clicks: number;
  leads: number;
  /** False on days the listing was not ACTIVE, so it could not be shown. */
  eligible: boolean;
}

export interface PlacementDelivery extends OrderPlacement {
  surfaceName: string;
  impressions: number;
  clicks: number;
  /** Clicks per impression, 0 to 1; null with no impressions. */
  ctr: number | null;
  leads: number;
  /** ALERT_EMAIL only: alerts the home was sent in. */
  sends?: number;
  days: DeliveryDay[];
  ineligibleDays: string[];
}

export interface DeliveryReport {
  orderId: string;
  refreshedAt: string;
  placements: PlacementDelivery[];
}

export interface BillingDetails {
  legalName: string;
  gstin: string | null;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  /** Derived from the GSTIN when one is given. */
  stateCode: string;
  pincode: string;
}

// -- notification preferences (§3.16) -----------------------------------------

export type NotificationCategory =
  | "ALERTS"
  | "LISTING_UPDATES"
  | "TIPS_AND_OFFERS"
  | "TRANSACTIONAL"
  | "SECURITY";

/** A channel is null where it does not apply to the category. */
export interface NotificationCategoryPreference {
  key: NotificationCategory;
  email: boolean | null;
  inApp: boolean | null;
  sms: boolean | null;
  whatsapp: boolean | null;
  /** Locked rows cannot be turned off (transactional and security mail). */
  locked: boolean;
}

export interface NotificationPreferences {
  categories: NotificationCategoryPreference[];
}
