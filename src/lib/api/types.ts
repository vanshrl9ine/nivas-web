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
  errors?: { field: string; message: string }[];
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
}

export interface ImageResponse {
  id: string;
  url: string;
  caption: string | null;
  position: number;
  width: number | null;
  height: number | null;
}

/** An enquiry the signed-in user sent. No status, on purpose: that is the seller's CRM. */
export interface SentEnquiry {
  id: string;
  propertyId: string;
  propertyTitle: string;
  message: string | null;
  createdAt: string;
}

export interface OwnerResponse {
  id: string;
  fullName: string | null;
  phone: string | null;
}

export interface PropertyDetailResponse {
  id: string;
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
  owner: OwnerResponse;
  publishedAt: string | null;
  /** When a live listing drops out of search unless refreshed. Null until first published. */
  expiresAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface OwnerListingResponse {
  id: string;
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

export interface ImagePayload {
  url: string;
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
  images?: ImagePayload[];
}

// -- search ------------------------------------------------------------------

export interface PropertySummary {
  id: string;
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
}

export interface FacetBucket {
  key: string;
  label: string;
  count: number;
}

export interface PriceStats {
  min: number | null;
  max: number | null;
  avg: number | null;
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
  publishedAfter?: string;
  lat?: number;
  lon?: number;
  radiusKm?: number;
  topLeftLat?: number;
  topLeftLon?: number;
  bottomRightLat?: number;
  bottomRightLon?: number;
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
}

export interface LeadAcceptedResponse {
  id: string;
  status: LeadStatus;
  createdAt: string;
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
}

export interface UpsertSavedSearchRequest {
  name: string;
  criteria: SearchCriteria;
  alertFrequency?: AlertFrequency;
}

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
}

export interface UnreadCountResponse {
  count: number;
}

// -- billing -----------------------------------------------------------------

export const PACKAGE_TYPES = ["LISTING", "BOOST", "AUDIENCE_MAXIMIZER"] as const;
export type PackageType = (typeof PACKAGE_TYPES)[number];

export const ORDER_STATUSES = ["CREATED", "PAID", "FAILED", "REFUND_DUE", "REFUNDED"] as const;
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
}

export interface CheckoutRequest {
  packageCode: string;
  /** Required for BOOST and AUDIENCE_MAXIMIZER; ignored otherwise. */
  propertyId?: string | null;
  city?: string | null;
  couponCode?: string | null;
  buyerState?: string | null;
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
  city: string | null;
  /** True when one advertiser holds every hero slot for the city. */
  takeover: boolean;
  sections: HomeSection[];
}
