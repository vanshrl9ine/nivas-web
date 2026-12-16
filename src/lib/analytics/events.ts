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

import type { ListingType, PropertyType, Role } from "@/lib/api/types";

export type SignInMethod = "email" | "phone_otp";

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
  is_verified?: boolean;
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

/** A listing shown in a paid placement, as a GA4 ecommerce item. */
export interface PromotedListingItem {
  item_id: string;
  item_name: string;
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
  otp_requested: Record<string, never>;
  otp_failed: { reason: string };
  logout: Record<string, never>;

  // Finding a home
  search: {
    search_term?: string;
    listing_type?: ListingType;
    city?: string;
    bedrooms?: string;
    min_price?: number;
    max_price?: number;
    sort?: string;
    near_me: boolean;
    filter_count: number;
    result_count: number;
  };
  select_item: ListingParams & { item_list_name: string; index: number };
  view_item: ListingParams;
  add_to_wishlist: ListingParams;
  remove_from_wishlist: ListingParams;
  generate_lead: ListingParams & { lead_source: string };
  saved_search_created: { has_search_term: boolean; filter_count: number };

  // Selling
  post_listing_start: Record<string, never>;
  post_listing_submitted: ListingParams;
  listing_status_changed: ListingParams & { to_status: string };
  listing_refreshed: ListingParams;
  lead_status_changed: { lead_id: string; to_status: string };
  leads_exported: Record<string, never>;

  // Paying
  view_item_list: { item_list_name: string; items: PlanItem[] };
  begin_checkout: { currency: string; value: number; coupon?: string; items: PlanItem[] };
  purchase: {
    transaction_id: string;
    currency: string;
    value: number;
    coupon?: string;
    items: PlanItem[];
  };

  // Paid placements: impressions and clicks, so a seller can be shown what a
  // takeover or boost actually delivered.
  view_promotion: PromotionParams;
  select_promotion: PromotionParams;

  // Notifications
  notification_opened: { notification_type: string };
}

export type EventName = keyof AnalyticsEvents;

/** Every event name, for the test that holds them to GA4's naming rules. */
export const EVENT_NAMES: readonly EventName[] = [
  "login",
  "sign_up",
  "otp_requested",
  "otp_failed",
  "logout",
  "search",
  "select_item",
  "view_item",
  "add_to_wishlist",
  "remove_from_wishlist",
  "generate_lead",
  "saved_search_created",
  "post_listing_start",
  "post_listing_submitted",
  "listing_status_changed",
  "listing_refreshed",
  "lead_status_changed",
  "leads_exported",
  "view_item_list",
  "begin_checkout",
  "purchase",
  "view_promotion",
  "select_promotion",
  "notification_opened",
] as const satisfies readonly EventName[];
