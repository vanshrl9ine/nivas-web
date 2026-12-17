/**
 * Every analytics event Nivas sends, with the params each one carries.
 *
 * One scheme: GA4-native, snake_case verb_object names and snake_case params.
 * Where GA4 has a recommended event for the moment (login, sign_up, search,
 * view_item, select_item, add_to_wishlist, generate_lead, begin_checkout,
 * purchase) that name is used, so GA's built-in reports understand it.
 *
 * Adding an event means adding it here first. `track()` only accepts names
 * from this map, and the compiler checks every call site's params against it,
 * so an event cannot exist in code yet silently never reach GA.
 */

import type {
  ListingType,
  PropertyType,
  ReportReason,
  Role,
} from "@/lib/api/types";

export type SignInMethod = "email" | "phone_otp";

/** Which contact surface a lead or reveal came from. */
export type CtaLocation = "contact_card" | "sticky_bar";

/**
 * The named lists of listings (and plans) for view_item_list and select_item.
 * The events take a plain string for now, because shared card components pass
 * their `listName` through; use one of these.
 */
export type ItemListName =
  | "search_results"
  | "landing_results"
  | "city_hub"
  | "locality_hub"
  | "home"
  | "plans"
  | "similar_homes"
  | "trending"
  | "recent"
  | "my_enquiries"
  | "nearby_localities"
  /** The sponsored home under an in-app alert (F-07). */
  | "alert_inapp";

/** Why a one-time code was sent. */
export type OtpPurpose = "sign_in" | "verify_phone" | "lead_contact";

/** How a seller placed the listing on the map (F-14). */
export type LocationMethod =
  | "locality_centroid"
  | "map_pin"
  | "manual_coordinates";

/** Where a saved search was created from (F-18). */
export type SavedSearchSource =
  | "landing"
  | "locality_hub"
  | "city_hub"
  | "search"
  | "no_results"
  | "city_waitlist";

/** The template a page was rendered from, for page_view and web_vitals. */
export type PageType =
  | "home"
  | "city"
  | "locality"
  | "landing"
  | "listing"
  | "search"
  | "post_property"
  | "legal"
  | "safety"
  | "my_enquiries"
  | "dashboard"
  | "account"
  | "auth"
  | "not_found"
  | "other";

/** The listing fields that make reports sliceable, sent with listing events. */
export interface ListingParams {
  listing_id: string;
  listing_type?: ListingType;
  property_type?: PropertyType;
  city?: string;
  locality?: string;
  bedrooms?: number;
  /** Rupees: the asking rent or sale price. */
  price?: number;
}

/** A GA4 ecommerce item. Plans and boosts are the only things sold. */
export interface PlanItem {
  item_id: string;
  item_name: string;
  item_category: string;
  /** Rupees. */
  price: number;
  quantity: 1;
}

/** A listing in a named list (similar homes, trending, ...), as a GA4 item. */
export interface ListingItem {
  item_id: string;
  item_name?: string;
  item_category?: string;
  location_id?: string;
  price?: number;
  index: number;
}

/**
 * A listing shown in a paid placement, as a GA4 ecommerce item. No
 * `item_name`: the seller's title is free text (review W1-FE2-1).
 */
export interface PromotedListingItem {
  item_id: string;
  item_category?: string;
  location_id?: string;
  price?: number;
  index: number;
}

/**
 * GA4's promotion params. promotion_id names the inventory (the slot that was
 * sold), so reports group by product rather than by page.
 */
export interface PromotionParams {
  promotion_id: string;
  promotion_name: string;
  creative_slot: string;
  location_id?: string;
  items: PromotedListingItem[];
}

export interface AnalyticsEvents {
  // Identity
  login: { method: SignInMethod };
  sign_up: { method: SignInMethod; user_role: Role };
  /** `reason` is set when no code could be sent (`sms_unavailable`). */
  otp_requested: { reason?: string; purpose?: OtpPurpose };
  otp_failed: { reason: string; purpose?: OtpPurpose };
  otp_verified: { purpose: OtpPurpose };
  logout: Record<string, never>;
  password_changed: Record<string, never>;
  /** Names only: the section or the fields changed, never their values. */
  profile_updated: { section?: string; fields?: string };
  account_deleted: Record<string, never>;

  // Finding a home
  /**
   * GA4's search event without `search_term`: the keyword box is free text,
   * which never goes in a param (PD §9). Whether one was typed is enough.
   */
  search: {
    has_search_term: boolean;
    listing_type?: ListingType;
    city?: string;
    bedrooms?: string;
    min_price?: number;
    max_price?: number;
    sort?: string;
    near_me: boolean;
    filter_count: number;
    result_count: number;
    seller_type?: "owner" | "agent";
  };
  /** One filter changed on /search. Values are enums or numbers, never free text. */
  filter_applied: { filter_name: string; filter_value?: string };
  select_item: ListingParams & { item_list_name: ItemListName; index: number };
  view_item: ListingParams;
  add_to_wishlist: ListingParams;
  remove_from_wishlist: ListingParams;
  generate_lead: ListingParams & {
    lead_source: string;
    cta_location?: CtaLocation;
    phone_verified?: boolean;
  };
  /** A seller's number shown to a signed-in seeker. Never the number itself. */
  contact_reveal: {
    listing_id: string;
    cta_location: CtaLocation;
    promotion?: boolean;
  };
  /** The reason code only; the optional details text never goes to GA. */
  report_listing: { listing_id: string; reason: ReportReason };
  share: { method: string; content_type: string; item_id: string };
  saved_search_created: {
    has_search_term: boolean;
    filter_count: number;
    frequency?: string;
    source?: SavedSearchSource;
  };
  alert_unsubscribed: { scope: "search" | "all" };
  empty_state_action: { action: string };
  faq_expanded: { page_type: PageType; question_key: string };
  safety_link_clicked: { from: string };
  not_found_view: { path_type: string };

  // Selling
  post_listing_start: { source?: string };
  post_listing_submitted: ListingParams & {
    location_method?: LocationMethod;
    address_visibility?: "public" | "private";
  };
  photo_upload_completed: { count: number; total_ms: number };
  photo_upload_failed: { reason: string };
  publish_check_blocked: { check: string };
  publish_check_warned: { check: string };
  listing_status_changed: ListingParams & { to_status: string };
  listing_refreshed: ListingParams;
  lead_status_changed: { lead_id: string; to_status: string };
  leads_exported: Record<string, never>;

  // Lists of listings and of plans
  view_item_list: {
    item_list_name: ItemListName;
    items: PlanItem[] | ListingItem[];
  };

  // Paying
  begin_checkout: {
    currency: string;
    value: number;
    coupon?: string;
    item_category?: string;
    items: PlanItem[];
  };
  purchase: {
    transaction_id: string;
    currency: string;
    value: number;
    coupon?: string;
    items: PlanItem[];
  };
  payment_failed: { reason_code: string };
  payment_retry: Record<string, never>;
  billing_details_saved: Record<string, never>;
  boost_moved: { surface: string };
  placement_report_viewed: { order_id: string; surface: string };
  placement_report_exported: { order_id?: string };

  // Paid placements: impressions and clicks, so a seller can be shown what a
  // takeover or boost actually delivered.
  view_promotion: PromotionParams;
  select_promotion: PromotionParams;

  // Notifications
  notification_opened: { notification_type: string };

  // Pages and performance
  /** Sent by pageView(), not track(): listed so its params are typed too. */
  page_view: {
    page_location: string;
    page_path: string;
    page_title: string;
    page_type?: PageType;
    landing_template?: string;
  };
  /** Core Web Vitals from the field (F-35). Path templates only, no query strings. */
  web_vitals: {
    metric_name: "LCP" | "INP" | "CLS" | "FCP" | "TTFB";
    value: number;
    rating: "good" | "needs-improvement" | "poor";
    page_type: PageType;
    metric_id: string;
    navigation_type?: string;
  };
}

export type EventName = keyof AnalyticsEvents;

/** Every event name, for the test that holds them to GA4's naming rules. */
export const EVENT_NAMES = [
  "login",
  "sign_up",
  "otp_requested",
  "otp_failed",
  "otp_verified",
  "logout",
  "password_changed",
  "profile_updated",
  "account_deleted",
  "search",
  "filter_applied",
  "select_item",
  "view_item",
  "add_to_wishlist",
  "remove_from_wishlist",
  "generate_lead",
  "contact_reveal",
  "report_listing",
  "share",
  "saved_search_created",
  "alert_unsubscribed",
  "empty_state_action",
  "faq_expanded",
  "safety_link_clicked",
  "not_found_view",
  "post_listing_start",
  "post_listing_submitted",
  "photo_upload_completed",
  "photo_upload_failed",
  "publish_check_blocked",
  "publish_check_warned",
  "listing_status_changed",
  "listing_refreshed",
  "lead_status_changed",
  "leads_exported",
  "view_item_list",
  "begin_checkout",
  "purchase",
  "payment_failed",
  "payment_retry",
  "billing_details_saved",
  "boost_moved",
  "placement_report_viewed",
  "placement_report_exported",
  "view_promotion",
  "select_promotion",
  "notification_opened",
  "page_view",
  "web_vitals",
] as const satisfies readonly EventName[];

/** Compile-time check that EVENT_NAMES lists every event in the map. */
type Missing = Exclude<EventName, (typeof EVENT_NAMES)[number]>;
const everyEventListed: [Missing] extends [never] ? true : Missing = true;
void everyEventListed;

/**
 * The events marked as conversions in GA. `listing_published` is sent by the
 * server (listing-service, F-36), never by the web, so it is not an EventName;
 * `purchase` is sent by both, de-duplicated on the transaction id.
 */
export const CONVERSION_EVENTS = [
  "generate_lead",
  "contact_reveal",
  "sign_up",
  "listing_published",
  "purchase",
] as const;
