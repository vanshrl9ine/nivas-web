import { apiFetch, apiFetchBlob, toQueryString } from "./client";
import type {
  CheckoutRequest,
  CheckoutResponse,
  CreateLeadRequest,
  EntitlementsResponse,
  HomePageResponse,
  InvoiceResponse,
  LeadAcceptedResponse,
  LeadNote,
  LeadResponse,
  LeadStats,
  LeadStatus,
  ListingCard,
  ListingQuality,
  LocalityResponse,
  NotificationItem,
  OrderResponse,
  OtpRequestedResponse,
  OtpVerifyRequest,
  OwnerListingResponse,
  PackageResponse,
  PageResponse,
  PortfolioOverview,
  PropertyDetailResponse,
  PropertyStatus,
  PropertySummary,
  RegisterRequest,
  SavedListing,
  SavedSearchResponse,
  SentEnquiry,
  SearchCriteria,
  SearchResponse,
  StatusChangeRequest,
  TokenResponse,
  UnreadCountResponse,
  UpsertPropertyRequest,
  UpsertSavedSearchRequest,
  UserResponse,
} from "./types";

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

  /** Always 202 with the same body, registered number or not. */
  requestOtp: (phone: string) =>
    apiFetch<OtpRequestedResponse>("/api/v1/auth/otp/request", {
      method: "POST",
      body: { phone },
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
};

export const propertyApi = {
  // Not anonymous, unlike search: the view this records feeds "recently
  // viewed", which is keyed by the signed-in user when there is one. Sent
  // without the token, a signed-in buyer's trail would stay empty. A dead
  // session must not hide a public page, though, so it falls back to none.
  get: (id: string) =>
    apiFetch<PropertyDetailResponse>(`/api/v1/properties/${id}`, { optionalAuth: true }),

  getForOwner: (id: string) => apiFetch<PropertyDetailResponse>(`/api/v1/properties/${id}/manage`),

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
    apiFetch<PropertyDetailResponse>(`/api/v1/properties/${id}`, { method: "PUT", body }),

  /** `reason` matters only when closing (SOLD, RENTED, ARCHIVED). */
  changeStatus: (id: string, status: PropertyStatus, reason?: string | null) =>
    apiFetch<PropertyDetailResponse>(`/api/v1/properties/${id}/status`, {
      method: "PATCH",
      body: { status, reason: reason ?? null } satisfies StatusChangeRequest,
    }),

  /** "Still available": extends the expiry. Refused within 24h of the last one. */
  refresh: (id: string) =>
    apiFetch<PropertyDetailResponse>(`/api/v1/properties/${id}/refresh`, { method: "POST" }),

  /** Brings an EXPIRED listing back live with everything intact. */
  repost: (id: string) =>
    apiFetch<PropertyDetailResponse>(`/api/v1/properties/${id}/repost`, { method: "POST" }),

  quality: (id: string) => apiFetch<ListingQuality>(`/api/v1/properties/${id}/quality`),

  // The reason travels as a query parameter on DELETE, not in a body.
  archive: (id: string, reason?: string | null) =>
    apiFetch<void>(`/api/v1/properties/${id}?${toQueryString({ reason })}`, { method: "DELETE" }),
};

export const homeApi = {
  /** A city's home page: its takeover when one is sold, otherwise promoted and organic rails. */
  city: (city: string) =>
    apiFetch<HomePageResponse>(`/api/v1/home/${encodeURIComponent(city.toLowerCase())}`, {
      anonymous: true,
    }),
};

export const localityApi = {
  cities: () => apiFetch<string[]>("/api/v1/localities/cities", { anonymous: true }),

  byCity: (city: string) =>
    apiFetch<LocalityResponse[]>(`/api/v1/localities?${toQueryString({ city })}`, {
      anonymous: true,
    }),

  suggest: (q: string, city?: string) =>
    apiFetch<LocalityResponse[]>(`/api/v1/localities/suggest?${toQueryString({ q, city })}`, {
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
    apiFetch<LeadAcceptedResponse>(`/api/v1/properties/${propertyId}/leads`, {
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
      `/api/v1/properties/${propertyId}/leads?${toQueryString({ page, size })}`,
    ),

  updateStatus: (leadId: string, status: LeadStatus) =>
    apiFetch<LeadResponse>(`/api/v1/leads/${leadId}`, { method: "PATCH", body: { status } }),

  /** Newest first. */
  notes: (leadId: string) => apiFetch<LeadNote[]>(`/api/v1/leads/${leadId}/notes`),

  addNote: (leadId: string, body: string) =>
    apiFetch<LeadNote>(`/api/v1/leads/${leadId}/notes`, { method: "POST", body: { body } }),

  /** `null` clears the reminder. */
  setFollowUp: (leadId: string, followUpAt: string | null) =>
    apiFetch<LeadResponse>(`/api/v1/leads/${leadId}/follow-up`, {
      method: "PUT",
      body: { followUpAt },
    }),

  /** `due` narrows to follow-ups whose time has come. */
  followUps: (due: boolean, page = 0, size = 20) =>
    apiFetch<PageResponse<LeadResponse>>(
      `/api/v1/leads/follow-ups?${toQueryString({ due, page, size })}`,
    ),

  stats: () => apiFetch<LeadStats>("/api/v1/leads/stats"),

  /** Enquiries the signed-in user has sent, newest first. */
  sent: (page = 0, size = 20) =>
    apiFetch<PageResponse<SentEnquiry>>(`/api/v1/me/enquiries?${toQueryString({ page, size })}`),

  exportCsv: () => apiFetchBlob("/api/v1/leads/export.csv"),
};

export const savedSearchApi = {
  list: () => apiFetch<SavedSearchResponse[]>("/api/v1/saved-searches"),

  create: (body: UpsertSavedSearchRequest) =>
    apiFetch<SavedSearchResponse>("/api/v1/saved-searches", { method: "POST", body }),

  update: (id: string, body: UpsertSavedSearchRequest) =>
    apiFetch<SavedSearchResponse>(`/api/v1/saved-searches/${id}`, { method: "PUT", body }),

  run: (id: string) => apiFetch<SearchResponse>(`/api/v1/saved-searches/${id}/results`),

  remove: (id: string) => apiFetch<void>(`/api/v1/saved-searches/${id}`, { method: "DELETE" }),
};

export const notificationApi = {
  /** Unread first, newest first within each group. */
  list: (page = 0, size = 20) =>
    apiFetch<PageResponse<NotificationItem>>(
      `/api/v1/notifications?${toQueryString({ page, size })}`,
    ),

  unreadCount: () => apiFetch<UnreadCountResponse>("/api/v1/notifications/unread-count"),

  markRead: (id: string) => apiFetch<void>(`/api/v1/notifications/${id}/read`, { method: "POST" }),

  markAllRead: () =>
    apiFetch<{ updated: number }>("/api/v1/notifications/read-all", { method: "POST" }),
};

export const billingApi = {
  /**
   * With a scope (a city), placement packages also report how many slots are
   * free there.
   */
  packages: (scope?: string) =>
    apiFetch<PackageResponse[]>(`/api/v1/packages${scope ? `?${toQueryString({ scope })}` : ""}`, {
      anonymous: true,
    }),

  entitlements: () => apiFetch<EntitlementsResponse>("/api/v1/me/entitlements"),

  /**
   * Creates an order and registers it with the payment provider. It does not
   * take payment: the order is PAID only once the provider's signed webhook
   * reaches the backend.
   */
  checkout: (body: CheckoutRequest) =>
    apiFetch<CheckoutResponse>("/api/v1/checkout", { method: "POST", body }),

  orders: (page = 0, size = 20) =>
    apiFetch<PageResponse<OrderResponse>>(`/api/v1/orders?${toQueryString({ page, size })}`),

  order: (id: string) => apiFetch<OrderResponse>(`/api/v1/orders/${id}`),

  /** 404 until the order is paid; only a paid order is invoiced. */
  invoice: (id: string) => apiFetch<InvoiceResponse>(`/api/v1/orders/${id}/invoice`),
};

export const shortlistApi = {
  list: () => apiFetch<SavedListing[]>("/api/v1/shortlist"),

  /** PUT because saving is idempotent: a double-tapped heart is harmless. */
  save: (propertyId: string, note?: string | null) =>
    apiFetch<void>(`/api/v1/shortlist/${propertyId}`, {
      method: "PUT",
      body: { note: note ?? null },
    }),

  remove: (propertyId: string) =>
    apiFetch<void>(`/api/v1/shortlist/${propertyId}`, { method: "DELETE" }),

  /**
   * Works signed out too — the backend falls back to a fingerprint of the
   * client — so the token is sent when there is one, not required.
   */
  recentlyViewed: () =>
    apiFetch<ListingCard[]>("/api/v1/me/recently-viewed", { optionalAuth: true }),
};
