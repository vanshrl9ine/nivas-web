import { apiFetch, apiFetchBlob, toQueryString } from "./client";
import { seg } from "./path";
import type {
  BillingDetails,
  ChangePasswordRequest,
  CheckoutRequest,
  CheckoutResponse,
  CompareResponse,
  ConfirmPaymentRequest,
  ContactRevealRequest,
  ContactRevealResponse,
  CreateLeadRequest,
  CreateUploadRequest,
  CreditNote,
  DeleteAccountRequest,
  DeliveryReport,
  EntitlementsResponse,
  ForgotPasswordRequest,
  HomePageResponse,
  InvoiceResponse,
  LeadAcceptedResponse,
  LeadCounts,
  LeadNote,
  LeadOtpResponse,
  LeadResponse,
  LeadStats,
  LeadStatus,
  ListingCard,
  ListingQuality,
  ListingReport,
  LocalityResponse,
  LocalitySuggestion,
  MapQuery,
  MediaConfig,
  ModerationAuditEntry,
  ModerationQueueItem,
  ModerationQueueType,
  MyEnquiry,
  NotificationItem,
  NotificationPreferences,
  OrderPlacement,
  OrderResponse,
  OrderStatus,
  OtpChannel,
  OtpRequestedResponse,
  OtpVerifyRequest,
  OwnerListingResponse,
  PackageResponse,
  PageResponse,
  PlacementDelivery,
  PortfolioOverview,
  PropertyDetailResponse,
  PropertyStatus,
  PropertySummary,
  PromotedParams,
  PromotionEventsRequest,
  RegisterRequest,
  ReportListingRequest,
  ResetPasswordRequest,
  SavedListing,
  SavedSearchResponse,
  SentEnquiry,
  SearchCriteria,
  SearchResponse,
  SearchSuggestions,
  SellerTypeChangeRequest,
  StatusChangeRequest,
  TakedownRequest,
  TokenResponse,
  UnreadCountResponse,
  UnsubscribePreview,
  UnsubscribeScope,
  UpdateProfileRequest,
  UploadStatus,
  UploadStatusResponse,
  UploadTicket,
  UpsertPropertyRequest,
  UpsertSavedSearchRequest,
  UserResponse,
  ViewerResponse,
} from "./types";
import type {
  MapResponse,
  PlaceCity,
  PromotedServeResponse,
  Relaxations,
} from "./types-seo";

/** One function per endpoint, so no component ever builds a URL by hand. */

export const authApi = {
  register: (body: RegisterRequest) =>
    apiFetch<TokenResponse>("/api/v1/auth/register", { method: "POST", body, anonymous: true }),

  login: (email: string, password: string) =>
    apiFetch<TokenResponse>("/api/v1/auth/login", {
      method: "POST",
      body: { email, password },
      anonymous: true,
    }),

  /**
   * Always 202 with the same body, registered number or not. `503
   * sms_unavailable` when no code can be sent; `400 channel_unavailable` for
   * WhatsApp while it is off.
   */
  requestOtp: (phone: string, channel?: OtpChannel) =>
    apiFetch<OtpRequestedResponse>("/api/v1/auth/otp/request", {
      method: "POST",
      body: { phone, channel },
      anonymous: true,
    }),

  /** Signs in, creating the account on a number's first successful code. */
  verifyOtp: (body: OtpVerifyRequest) =>
    apiFetch<TokenResponse>("/api/v1/auth/otp/verify", { method: "POST", body, anonymous: true }),

  me: () => apiFetch<UserResponse>("/api/v1/auth/me"),

  logout: (refreshToken: string) =>
    apiFetch<void>("/api/v1/auth/logout", {
      method: "POST",
      body: { refreshToken },
      anonymous: true,
    }),

  logoutEverywhere: () => apiFetch<void>("/api/v1/auth/logout-all", { method: "POST" }),

  /** Always 202, whether or not the address has an account. */
  forgotPassword: (body: ForgotPasswordRequest) =>
    apiFetch<void>("/api/v1/auth/password/forgot", { method: "POST", body, anonymous: true }),

  /** 204 and every session signed out; `400 invalid_token` or `validation_failed`. */
  resetPassword: (body: ResetPasswordRequest) =>
    apiFetch<void>("/api/v1/auth/password/reset", { method: "POST", body, anonymous: true }),

  /**
   * Sends a code to verify the signed-in user's number: always 202 (no
   * `phone_in_use` here any more, BE3), or `503 sms_unavailable`.
   */
  requestPhoneVerification: (phone: string) =>
    apiFetch<void>("/api/v1/auth/me/phone/request", { method: "POST", body: { phone } }),

  /** The updated account, now `phoneVerified`. `400 invalid_code`, `409 phone_in_use`. */
  verifyPhone: (phone: string, code: string) =>
    apiFetch<UserResponse>("/api/v1/auth/me/phone/verify", {
      method: "POST",
      body: { phone, code },
    }),

  /** `400 invalid_rera_number`. */
  updateProfile: (body: UpdateProfileRequest) =>
    apiFetch<UserResponse>("/api/v1/auth/me/profile", { method: "PATCH", body }),

  /** Sends a verification link to the new address. `409 email_in_use`. */
  changeEmail: (email: string) =>
    apiFetch<void>("/api/v1/auth/me/email", { method: "POST", body: { email } }),

  /** Called by the page the email links to, never on the link's GET itself (DEC-16). */
  verifyEmail: (token: string) =>
    apiFetch<void>("/api/v1/auth/email/verify", {
      method: "POST",
      body: { token },
      anonymous: true,
    }),

  /** Signs out other sessions. `400 weak_password`, `403 reauth_required`. */
  changePassword: (body: ChangePasswordRequest) =>
    apiFetch<void>("/api/v1/auth/me/password", { method: "POST", body }),

  /** Anonymises and disables the account. `403 reauth_required`. */
  deleteAccount: (body: DeleteAccountRequest) =>
    apiFetch<void>("/api/v1/auth/me", { method: "DELETE", body }),
};

export const placesApi = {
  /** Active cities, sorted by name, with their pincode prefixes. */
  cities: () => apiFetch<PlaceCity[]>("/api/v1/places/cities", { anonymous: true }),
};

export const searchApi = {
  /** Listings most viewed today, for the home page. */
  trending: (limit = 6) =>
    apiFetch<PropertySummary[]>(`/api/v1/search/trending?${toQueryString({ limit })}`, {
      anonymous: true,
    }),

  search: (criteria: SearchCriteria) =>
    apiFetch<SearchResponse>(`/api/v1/search?${toQueryString({ ...criteria })}`, {
      // Search is public. Sending a token anyway would mean a stale one triggers
      // a pointless refresh on a page that never needed authentication.
      anonymous: true,
    }),

  /** Type-ahead for the search box: phrases and places for a partly typed search. */
  suggest: (q: string, city?: string, signal?: AbortSignal) =>
    apiFetch<SearchSuggestions>(`/api/v1/search/suggest?${toQueryString({ q, city })}`, {
      anonymous: true,
      signal,
    }),

  /**
   * Promoted cards matching the page's own query (§3.10). Never personalised,
   * so never signed. Gives up after 2 s: promotion must not hold up a page,
   * and callers render nothing on failure.
   */
  promoted: (params: PromotedParams) =>
    apiFetch<PromotedServeResponse>(
      `/api/v1/search/promoted?${toQueryString({ ...params, surfaces: params.surfaces.join(",") })}`,
      { anonymous: true, signal: AbortSignal.timeout(2000) },
    ),

  /** Ways to widen a search with few or no results (F-18). */
  relaxations: (criteria: SearchCriteria) =>
    apiFetch<Relaxations>(`/api/v1/search/relaxations?${toQueryString({ ...criteria })}`, {
      anonymous: true,
    }),

  /** Clusters or pins for the visible map area (F-37). */
  map: (query: MapQuery) =>
    apiFetch<MapResponse>(`/api/v1/search/map?${toQueryString({ ...query })}`, {
      anonymous: true,
    }),
};

export const propertyApi = {
  // Not anonymous, unlike search: the view this records feeds "recently
  // viewed", which is keyed by the signed-in user when there is one. Sent
  // without the token, a signed-in buyer's trail would stay empty. A dead
  // session must not hide a public page, though, so it falls back to none.
  get: (id: string) =>
    apiFetch<PropertyDetailResponse>(`/api/v1/properties/${seg(id)}`, { optionalAuth: true }),

  getForOwner: (id: string) => apiFetch<PropertyDetailResponse>(`/api/v1/properties/${seg(id)}/manage`),

  // An explicit, total order: without one the backend's pages overlap (its
  // query has no ORDER BY), so paging showed some listings twice and others
  // never. Most recently changed first, the id breaking ties.
  listMine: (status?: PropertyStatus, page = 0, size = 20) =>
    apiFetch<PageResponse<OwnerListingResponse>>(
      `/api/v1/properties/mine?${toQueryString({
        status,
        page,
        size,
        sort: ["updatedAt,desc", "id,asc"],
      })}`,
    ),

  create: (body: UpsertPropertyRequest) =>
    apiFetch<PropertyDetailResponse>("/api/v1/properties", { method: "POST", body }),

  update: (id: string, body: UpsertPropertyRequest) =>
    apiFetch<PropertyDetailResponse>(`/api/v1/properties/${seg(id)}`, { method: "PUT", body }),

  /** `reason` matters only when closing (SOLD, RENTED, ARCHIVED). */
  changeStatus: (id: string, status: PropertyStatus, reason?: string | null) =>
    apiFetch<PropertyDetailResponse>(`/api/v1/properties/${seg(id)}/status`, {
      method: "PATCH",
      body: { status, reason: reason ?? null } satisfies StatusChangeRequest,
    }),

  /** "Still available": extends the expiry. Refused within 24h of the last one. */
  refresh: (id: string) =>
    apiFetch<PropertyDetailResponse>(`/api/v1/properties/${seg(id)}/refresh`, { method: "POST" }),

  /** Brings an EXPIRED listing back live with everything intact. */
  repost: (id: string) =>
    apiFetch<PropertyDetailResponse>(`/api/v1/properties/${seg(id)}/repost`, { method: "POST" }),

  quality: (id: string) => apiFetch<ListingQuality>(`/api/v1/properties/${seg(id)}/quality`),

  // The reason travels as a query parameter on DELETE, not in a body.
  archive: (id: string, reason?: string | null) =>
    apiFetch<void>(`/api/v1/properties/${seg(id)}?${toQueryString({ reason })}`, { method: "DELETE" }),

  /**
   * Reports a listing (F-24). Anyone may report; signed in, the report counts
   * toward hiding it (DEC-15). `409 already_reported`, `429 rate_limited`.
   */
  report: (id: string, body: ReportListingRequest) =>
    apiFetch<void>(`/api/v1/properties/${seg(id)}/reports`, {
      method: "POST",
      body,
      optionalAuth: true,
    }),
};

export const contactApi = {
  /**
   * Whether the signed-in viewer owns this listing (BE1-05), so the contact
   * card can offer "Manage" instead of contact buttons. `401` anonymous.
   */
  viewer: (propertyId: string) =>
    apiFetch<ViewerResponse>(`/api/v1/properties/${seg(propertyId)}/viewer`),

  /**
   * The seller's number, for a signed-in user with a verified phone (DEC-01).
   * Recorded as a lead. Never log or track the response.
   */
  reveal: (propertyId: string, body: ContactRevealRequest = {}) =>
    apiFetch<ContactRevealResponse>(`/api/v1/properties/${seg(propertyId)}/contact-reveal`, {
      method: "POST",
      body,
    }),
};

export const homeApi = {
  /** A city's home page: its takeover when one is sold, otherwise promoted and organic rails. */
  city: (city: string) =>
    apiFetch<HomePageResponse>(`/api/v1/home/${seg(city.toLowerCase())}`, {
      anonymous: true,
    }),
};

export const localityApi = {
  cities: () => apiFetch<string[]>("/api/v1/localities/cities", { anonymous: true }),

  byCity: (city: string) =>
    apiFetch<LocalityResponse[]>(`/api/v1/localities?${toQueryString({ city })}`, {
      anonymous: true,
    }),

  /** Type-ahead (BE1-17): centroids, no ids; match on `slug` against `byCity`. */
  suggest: (q: string, city?: string) =>
    apiFetch<LocalitySuggestion[]>(`/api/v1/localities/suggest?${toQueryString({ q, city })}`, {
      anonymous: true,
    }),
};

export const analyticsApi = {
  /** The seller's views and enquiries over the last `days`, against the days before. */
  overview: (days = 30) =>
    apiFetch<PortfolioOverview>(`/api/v1/analytics/overview?${toQueryString({ days })}`),
};

export const leadApi = {
  /**
   * The idempotency key makes a double-submitted enquiry safe. It is generated
   * per form instance, not per click, so a second click of the same form reuses
   * it and the backend returns the original lead.
   */
  create: (propertyId: string, body: CreateLeadRequest, idempotencyKey: string) =>
    apiFetch<LeadAcceptedResponse>(`/api/v1/properties/${seg(propertyId)}/leads`, {
      method: "POST",
      body,
      headers: { "Idempotency-Key": idempotencyKey },
      // Enquiring needs no account; a stale session must not block it.
      optionalAuth: true,
    }),

  inbox: (page = 0, size = 20) =>
    apiFetch<PageResponse<LeadResponse>>(`/api/v1/leads?${toQueryString({ page, size })}`),

  forProperty: (propertyId: string, page = 0, size = 20) =>
    apiFetch<PageResponse<LeadResponse>>(
      `/api/v1/properties/${seg(propertyId)}/leads?${toQueryString({ page, size })}`,
    ),

  updateStatus: (leadId: string, status: LeadStatus) =>
    apiFetch<LeadResponse>(`/api/v1/leads/${seg(leadId)}`, { method: "PATCH", body: { status } }),

  /** Newest first. */
  notes: (leadId: string) => apiFetch<LeadNote[]>(`/api/v1/leads/${seg(leadId)}/notes`),

  addNote: (leadId: string, body: string) =>
    apiFetch<LeadNote>(`/api/v1/leads/${seg(leadId)}/notes`, { method: "POST", body: { body } }),

  /** `null` clears the reminder. */
  setFollowUp: (leadId: string, followUpAt: string | null) =>
    apiFetch<LeadResponse>(`/api/v1/leads/${seg(leadId)}/follow-up`, {
      method: "PUT",
      body: { followUpAt },
    }),

  /** `due` narrows to follow-ups whose time has come. */
  followUps: (due: boolean, page = 0, size = 20) =>
    apiFetch<PageResponse<LeadResponse>>(
      `/api/v1/leads/follow-ups?${toQueryString({ due, page, size })}`,
    ),

  stats: () => apiFetch<LeadStats>("/api/v1/leads/stats"),

  /**
   * Sends a code to the enquirer's number when verified enquiries are on
   * (F-28). `503 sms_unavailable`, `429 rate_limited`.
   */
  requestOtp: (propertyId: string, phone: string) =>
    apiFetch<LeadOtpResponse>(`/api/v1/properties/${seg(propertyId)}/leads/otp`, {
      method: "POST",
      body: { phone },
      anonymous: true,
    }),

  /** Enquiry counts for the seller's own listings; at most 50 ids. */
  counts: (propertyIds: string[]) =>
    apiFetch<LeadCounts>(`/api/v1/leads/counts?${toQueryString({ propertyIds: propertyIds.join(",") })}`),

  /** Enquiries and phone reveals the signed-in user made, newest first (BE3-14). */
  myEnquiries: () => apiFetch<MyEnquiry[]>("/api/v1/me/enquiries"),

  /**
   * Enquiries the signed-in user has sent, newest first.
   * @deprecated The paged shape from before BE3-14; use `myEnquiries`.
   */
  sent: (page = 0, size = 20) =>
    apiFetch<PageResponse<SentEnquiry>>(`/api/v1/me/enquiries?${toQueryString({ page, size })}`),

  exportCsv: () => apiFetchBlob("/api/v1/leads/export.csv"),
};

export const savedSearchApi = {
  list: () => apiFetch<SavedSearchResponse[]>("/api/v1/saved-searches"),

  create: (body: UpsertSavedSearchRequest) =>
    apiFetch<SavedSearchResponse>("/api/v1/saved-searches", { method: "POST", body }),

  update: (id: string, body: UpsertSavedSearchRequest) =>
    apiFetch<SavedSearchResponse>(`/api/v1/saved-searches/${seg(id)}`, { method: "PUT", body }),

  run: (id: string) => apiFetch<SearchResponse>(`/api/v1/saved-searches/${seg(id)}/results`),

  remove: (id: string) => apiFetch<void>(`/api/v1/saved-searches/${seg(id)}`, { method: "DELETE" }),

  /** What an alert email's unsubscribe link would turn off. Changes nothing (DEC-16). */
  unsubscribePreview: (token: string) =>
    apiFetch<UnsubscribePreview>(
      `/api/v1/saved-searches/unsubscribe/preview?${toQueryString({ t: token })}`,
      { anonymous: true },
    ),

  /** No sign-in needed: the token is the authority. */
  unsubscribe: (token: string, scope: UnsubscribeScope) =>
    apiFetch<void>("/api/v1/saved-searches/unsubscribe", {
      method: "POST",
      body: { token, scope },
      anonymous: true,
    }),
};

export const notificationApi = {
  /** Unread first, newest first within each group. */
  list: (page = 0, size = 20) =>
    apiFetch<PageResponse<NotificationItem>>(
      `/api/v1/notifications?${toQueryString({ page, size })}`,
    ),

  unreadCount: () => apiFetch<UnreadCountResponse>("/api/v1/notifications/unread-count"),

  markRead: (id: string) => apiFetch<void>(`/api/v1/notifications/${seg(id)}/read`, { method: "POST" }),

  markAllRead: () =>
    apiFetch<{ updated: number }>("/api/v1/notifications/read-all", { method: "POST" }),

  preferences: () => apiFetch<NotificationPreferences>("/api/v1/notifications/preferences"),

  /** Locked categories are ignored by the server. */
  savePreferences: (body: NotificationPreferences) =>
    apiFetch<NotificationPreferences>("/api/v1/notifications/preferences", {
      method: "PUT",
      body,
    }),

  /** Turns email off for the category the token names. No sign-in needed. */
  unsubscribeCategory: (token: string) =>
    apiFetch<void>("/api/v1/notifications/preferences/unsubscribe", {
      method: "POST",
      body: { token },
      anonymous: true,
    }),
};

export const mediaApi = {
  /** Whether uploads are on, and the limits the form checks before sending. */
  config: () => apiFetch<MediaConfig>("/api/v1/media/config", { anonymous: true }),

  /** A presigned PUT for one photo. `400 unsupported_type|file_too_large`, `429 upload_quota`, `503 uploads_disabled`. */
  createUpload: (body: CreateUploadRequest) =>
    apiFetch<UploadTicket>("/api/v1/media/uploads", { method: "POST", body }),

  /** After the PUT: queues processing. `409 upload_missing`. */
  completeUpload: (uploadId: string) =>
    apiFetch<{ status: UploadStatus }>(`/api/v1/media/uploads/${seg(uploadId)}/complete`, {
      method: "POST",
    }),

  status: (uploadId: string) =>
    apiFetch<UploadStatusResponse>(`/api/v1/media/uploads/${seg(uploadId)}`),
};

export const billingApi = {
  /**
   * With a scope (a city or global locality slug), placement packages also
   * report how many slots are free there. With a listing (signed in), each
   * package says whether that listing can take it and previews where it shows.
   */
  packages: (scope?: string, listingId?: string) => {
    const query = toQueryString({ scope, listingId });
    return apiFetch<PackageResponse[]>(`/api/v1/packages${query ? `?${query}` : ""}`, {
      anonymous: !listingId,
    });
  },

  entitlements: () => apiFetch<EntitlementsResponse>("/api/v1/me/entitlements"),

  /**
   * Creates an order and registers it with the payment provider. It does not
   * take payment: the order is PAID only once the provider's signed webhook
   * reaches the backend.
   */
  checkout: (body: CheckoutRequest, idempotencyKey?: string) =>
    apiFetch<CheckoutResponse>("/api/v1/checkout", {
      method: "POST",
      body,
      // One key per checkout attempt: a double click or a retried request
      // returns the same order instead of creating a second one (BE2-08).
      headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined,
    }),

  orders: (page = 0, size = 20) =>
    apiFetch<PageResponse<OrderResponse>>(`/api/v1/orders?${toQueryString({ page, size })}`),

  order: (id: string) => apiFetch<OrderResponse>(`/api/v1/orders/${seg(id)}`),

  /** 404 until the order is paid; only a paid order is invoiced. */
  invoice: (id: string) => apiFetch<InvoiceResponse>(`/api/v1/orders/${seg(id)}/invoice`),

  /**
   * Hands the gateway's checkout result to the server, which verifies the
   * signature and reconciles; it never fulfils from this alone. `400 invalid_signature`.
   */
  confirmOrder: (id: string, body: ConfirmPaymentRequest) =>
    apiFetch<{ status: OrderStatus }>(`/api/v1/orders/${seg(id)}/confirm`, { method: "POST", body }),

  /** PENDING only; releases the slot. `409 order_not_pending`. */
  cancelOrder: (id: string) =>
    apiFetch<{ status: OrderStatus }>(`/api/v1/orders/${seg(id)}/cancel`, { method: "POST" }),

  /** A new order for a FAILED, EXPIRED or CANCELLED one. */
  retryOrder: (id: string) =>
    apiFetch<CheckoutResponse>(`/api/v1/orders/${seg(id)}/retry`, { method: "POST" }),

  /** What the order's placements delivered (F-08). */
  delivery: (id: string) => apiFetch<DeliveryReport>(`/api/v1/orders/${seg(id)}/delivery`),

  deliveryCsv: (id: string) => apiFetchBlob(`/api/v1/orders/${seg(id)}/delivery.csv`),

  invoicePdf: (id: string) => apiFetchBlob(`/api/v1/orders/${seg(id)}/invoice.pdf`),

  /** Undefined (204) until the buyer saves some. */
  billingDetails: () => apiFetch<BillingDetails | undefined>("/api/v1/me/billing-details"),

  /** `400 invalid_gstin`. */
  saveBillingDetails: (body: BillingDetails) =>
    apiFetch<BillingDetails>("/api/v1/me/billing-details", { method: "PUT", body }),
};

export const placementApi = {
  /** The seller's boosts, with what each delivered. */
  mine: (listingId?: string) =>
    apiFetch<PlacementDelivery[]>(
      `/api/v1/placements/mine${listingId ? `?${toQueryString({ listingId })}` : ""}`,
    ),

  /**
   * Moves a boost to another of the seller's ACTIVE listings, same end date.
   * `400 listing_not_eligible`, `409 scope_mismatch|already_promoted`.
   */
  move: (placementId: string, targetListingId: string) =>
    apiFetch<OrderPlacement>(`/api/v1/placements/${seg(placementId)}/move`, {
      method: "POST",
      body: { targetListingId },
    }),

  /** Ends a boost early, with a pro-rata credit note. */
  end: (placementId: string) =>
    apiFetch<OrderPlacement & { creditNote: CreditNote | null }>(
      `/api/v1/placements/${seg(placementId)}/end`,
      { method: "POST" },
    ),
};

export const promotionApi = {
  /**
   * Viewable impressions and clicks on promoted cards (§3.11). keepalive so a
   * click that navigates away still lands; signed when possible so a seller's
   * own views are not counted.
   */
  sendEvents: (body: PromotionEventsRequest) =>
    apiFetch<void>("/api/v1/analytics/promotion-events", {
      method: "POST",
      body,
      keepalive: true,
      optionalAuth: true,
    }),
};

/** ADMIN only; everyone else gets 403. */
/** `POST /admin/placements/{id}/cancel` `reason`: 1 to 500 characters. */
export const MAX_PLACEMENT_CANCEL_REASON = 500;

export const adminApi = {
  moderationQueue: (type: ModerationQueueType, page = 0) =>
    apiFetch<PageResponse<ModerationQueueItem>>(
      `/api/v1/admin/moderation/queue?${toQueryString({ type, page })}`,
    ),

  reports: (status = "OPEN", page = 0) =>
    apiFetch<PageResponse<ListingReport>>(
      `/api/v1/admin/listing-reports?${toQueryString({ status, page })}`,
    ),

  acknowledge: (listingId: string) =>
    apiFetch<void>(`/api/v1/admin/listings/${seg(listingId)}/acknowledge`, { method: "POST" }),

  /** Closes the listing (410 publicly) and tells the seller and reporters. */
  takedown: (listingId: string, body: TakedownRequest) =>
    apiFetch<void>(`/api/v1/admin/listings/${seg(listingId)}/takedown`, { method: "POST", body }),

  restore: (listingId: string) =>
    apiFetch<{ id: string; status: PropertyStatus }>(
      `/api/v1/admin/listings/${seg(listingId)}/restore`,
      { method: "POST" },
    ),

  dismissReports: (listingId: string, note: string) =>
    apiFetch<void>(`/api/v1/admin/listings/${seg(listingId)}/reports/dismiss`, {
      method: "POST",
      body: { note },
    }),

  audit: (listingId: string, page = 0) =>
    apiFetch<ModerationAuditEntry[]>(
      `/api/v1/admin/moderation/audit?${toQueryString({ listingId, page })}`,
    ),

  deactivateUser: (userId: string) =>
    apiFetch<void>(`/api/v1/admin/users/${seg(userId)}/deactivate`, { method: "POST" }),

  setSellerType: (userId: string, body: SellerTypeChangeRequest) =>
    apiFetch<UserResponse>(`/api/v1/admin/users/${seg(userId)}/seller-type`, {
      method: "POST",
      body,
    }),

  /**
   * Ends a placement and releases its slot. The reason (1–500 characters) is
   * required and audited (be2 wave 3): without one the API answers 400, so it
   * is refused here before any request.
   */
  cancelPlacement: (placementId: string, reason: string) => {
    const trimmed = reason.trim();
    if (trimmed.length === 0 || trimmed.length > MAX_PLACEMENT_CANCEL_REASON) {
      return Promise.reject(
        new RangeError(
          `A cancel reason of 1 to ${MAX_PLACEMENT_CANCEL_REASON} characters is required`,
        ),
      );
    }
    return apiFetch<void>(`/api/v1/admin/placements/${seg(placementId)}/cancel`, {
      method: "POST",
      body: { reason: trimmed },
    });
  },
};

export const compareApi = {
  /** 2 to 4 listing ids or refs; `400 invalid_parameter` otherwise. Public. */
  compare: (ids: readonly string[]) =>
    apiFetch<CompareResponse>(`/api/v1/compare?ids=${ids.map(encodeURIComponent).join(",")}`, {
      anonymous: true,
    }),
};

export const shortlistApi = {
  list: () => apiFetch<SavedListing[]>("/api/v1/shortlist"),

  /** PUT because saving is idempotent: a double-tapped heart is harmless. */
  save: (propertyId: string, note?: string | null) =>
    apiFetch<void>(`/api/v1/shortlist/${seg(propertyId)}`, {
      method: "PUT",
      body: { note: note ?? null },
    }),

  remove: (propertyId: string) =>
    apiFetch<void>(`/api/v1/shortlist/${seg(propertyId)}`, { method: "DELETE" }),

  /**
   * Works signed out too — the backend falls back to a fingerprint of the
   * client — so the token is sent when there is one, not required.
   */
  recentlyViewed: () =>
    apiFetch<ListingCard[]>("/api/v1/me/recently-viewed", { optionalAuth: true }),
};
