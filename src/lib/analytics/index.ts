/**
 * The analytics facade: the only module that talks to GA.
 *
 *   track("view_item", listingParams(property))
 *
 * Call sites pass explicit, typed params (see events.ts); nothing here reads
 * app state. Shared context that does not change per event, like the signed-in
 * user's role, is set once with identify() as a user property instead of being
 * repeated on every hit.
 *
 * GA only loads in the browser when NEXT_PUBLIC_GA_MEASUREMENT_ID is set; dev
 * and preview builds leave it unset, so their traffic never reaches the
 * production property. NEXT_PUBLIC_ANALYTICS_DEBUG=true logs every event to the
 * console (whether or not GA is loaded) and turns on GA's DebugView.
 */

import type { SearchCriteria, UserResponse } from "@/lib/api/types";

import {
  EVENT_NAMES,
  type AnalyticsEvents,
  type EventName,
  type ListingParams,
  type PlanItem,
  type PromotionParams,
  type SignInMethod,
} from "./events";
import { isValidName, MAX_EVENT_NAME_LENGTH, sanitizeParams } from "./limits";
import { pageContext, safePagePath, safeReferrer, type PageContext } from "./page";

export { ALLOWED_QUERY_KEYS, pageContext, safePagePath, type PageContext } from "./page";

type Gtag = (...args: unknown[]) => void;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: Gtag;
  }
}

export const GA_MEASUREMENT_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID ?? "";
export const ANALYTICS_DEBUG = process.env.NEXT_PUBLIC_ANALYTICS_DEBUG === "true";

/** Where the cookie banner keeps the visitor's answer: "granted" or "denied". */
export const ANALYTICS_CONSENT_KEY = "nivas.analytics.consent";

/** True only once the visitor has allowed analytics cookies on this browser. */
export function analyticsConsentGranted(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(ANALYTICS_CONSENT_KEY) === "granted";
  } catch {
    return false;
  }
}

function gtag(): Gtag | null {
  if (typeof window === "undefined") return null;
  return window.gtag ?? null;
}

function debug(label: string, payload?: unknown) {
  if (ANALYTICS_DEBUG && typeof console !== "undefined") {
    console.debug(`[analytics] ${label}`, payload ?? "");
  }
}

const KNOWN_EVENTS: ReadonlySet<string> = new Set(EVENT_NAMES);

/** True for a name in the catalogue that GA will accept. */
export function isKnownEvent(name: string): name is EventName {
  return KNOWN_EVENTS.has(name) && isValidName(name, MAX_EVENT_NAME_LENGTH);
}

/**
 * Pages that send nothing to GA at all: the admin console (F-25) is staff
 * work on other people's listings, not product use.
 */
export function untrackedPath(pathname: string): boolean {
  return /^\/admin(\/|$|\?)/.test(pathname);
}

function onUntrackedPage(): boolean {
  return typeof window !== "undefined" && untrackedPath(window.location?.pathname ?? "");
}

export function track<N extends EventName>(name: N, params: AnalyticsEvents[N]): void {
  if (onUntrackedPage()) return;
  if (!isKnownEvent(name)) {
    // The compiler stops unknown names; this stops a cast or a bad catalogue entry.
    debug(`refused event "${name}": not in the catalogue`);
    return;
  }
  const { params: clean, dropped } = sanitizeParams(params as Record<string, unknown>);
  if (dropped.length) debug(`${name}: dropped params`, dropped);
  debug(name, clean);
  gtag()?.("event", name, ANALYTICS_DEBUG ? { ...clean, debug_mode: true } : clean);
}

/**
 * One page_view per route. GA's automatic page_view is off (send_page_view:
 * false in the config call), because in a client-routed app it only sees the
 * first load; this is called on every navigation instead.
 *
 * GA only ever sees the safe form of the URL (review B-1): the path plus the
 * allow-listed query keys (`safePagePath`), never a token, search text or
 * `next=`. The same values are `set` on the GA config, so every later event on
 * the page (enhanced measurement included) reports them instead of the real
 * document location and referrer. Everything then passes the PII guard; a
 * value the guard refuses is replaced, not left out, because GA would fill a
 * missing one from the document itself.
 *
 * `context` defaults to what the path says (`pageContext`): `page_type` and,
 * on landings, `landing_template`.
 */
export function pageView(pathWithQuery: string, context?: Partial<PageContext>): void {
  if (typeof window === "undefined") return;
  if (untrackedPath(pathWithQuery)) return;
  const origin = window.location.origin;
  const safePath = safePagePath(pathWithQuery);
  const derived = pageContext(safePath);
  const raw: AnalyticsEvents["page_view"] = {
    page_location: origin + safePath,
    page_path: safePath,
    page_title: typeof document === "undefined" ? "" : document.title,
    page_type: context?.page_type ?? derived.page_type,
    landing_template: context?.landing_template ?? derived.landing_template,
  };
  const { params, dropped } = sanitizeParams(raw as unknown as Record<string, unknown>);
  if (dropped.length) debug("page_view: dropped params", dropped);
  // Never let GA fall back to the real location, path or title.
  const fallbackPath = safePath.split("?")[0].split("/").slice(0, 2).join("/") || "/";
  if (params.page_location === undefined) params.page_location = origin + fallbackPath;
  if (params.page_path === undefined) params.page_path = fallbackPath;
  if (params.page_title === undefined) params.page_title = "Nivas";

  const referrer =
    typeof document === "undefined" ? "" : safeReferrer(document.referrer ?? "", origin);
  const send = gtag();
  send?.("set", {
    page_location: params.page_location,
    page_title: params.page_title,
    page_referrer: referrer,
  });
  debug("page_view", params);
  send?.("event", "page_view", ANALYTICS_DEBUG ? { ...params, debug_mode: true } : params);
}

/**
 * Ties later hits to the signed-in account. Only the opaque account id goes to
 * GA, never an email or phone number.
 */
export function identify(user: UserResponse, method?: SignInMethod): void {
  const properties: Record<string, string> = {
    user_role: user.role.toLowerCase(),
    user_is_logged_in: "yes",
  };
  if (method) properties.sign_in_method = method;
  debug("identify", { user_id: user.id, ...properties });
  const send = gtag();
  if (!send) return;
  send("config", GA_MEASUREMENT_ID, { user_id: user.id, send_page_view: false });
  send("set", "user_properties", properties);
}

/** On sign-out: later hits belong to nobody. */
export function resetIdentity(): void {
  debug("reset identity");
  const send = gtag();
  if (!send) return;
  send("config", GA_MEASUREMENT_ID, { user_id: null, send_page_view: false });
  send("set", "user_properties", {
    user_role: null,
    user_is_logged_in: "no",
    sign_in_method: null,
  });
}

/**
 * Consent Mode v2. Everything starts denied (see AnalyticsScripts), which
 * leaves GA cookieless; granting analytics storage is the visitor's choice.
 * Ad storage stays denied: Nivas runs no ads.
 */
export function setAnalyticsConsent(granted: boolean): void {
  debug("consent", { analytics_storage: granted ? "granted" : "denied" });
  gtag()?.("consent", "update", { analytics_storage: granted ? "granted" : "denied" });
}

// ---------------------------------------------------------------- builders

interface ListingLike {
  id: string;
  listingType?: AnalyticsEvents["view_item"]["listing_type"] | null;
  propertyType?: AnalyticsEvents["view_item"]["property_type"] | null;
  city?: string | null;
  localityName?: string | null;
  locality?: { name?: string | null } | null;
  bedrooms?: number | null;
  price?: number | null;
  verified?: boolean | null;
}

/** The standard listing params from any of the API's listing shapes. */
export function listingParams(listing: ListingLike): ListingParams {
  return {
    listing_id: listing.id,
    listing_type: listing.listingType ?? undefined,
    property_type: listing.propertyType ?? undefined,
    city: listing.city ?? undefined,
    locality: listing.localityName ?? listing.locality?.name ?? undefined,
    bedrooms: listing.bedrooms ?? undefined,
    price: listing.price ?? undefined,
    is_verified: listing.verified ?? undefined,
  };
}

interface PlanLike {
  packageCode?: string;
  code?: string;
  packageName?: string;
  name?: string;
  packageType?: string;
}

/** A plan or boost as a GA4 ecommerce item. Prices are rupees. */
export function planItem(plan: PlanLike, rupees: number): PlanItem {
  return {
    item_id: plan.packageCode ?? plan.code ?? "unknown",
    item_name: plan.packageName ?? plan.name ?? "unknown",
    item_category: (plan.packageType ?? "plan").toLowerCase(),
    price: rupees,
    quantity: 1,
  };
}

/** The `search` event from the criteria the results page actually ran. */
export function searchParams(
  criteria: SearchCriteria,
  filterCount: number,
  resultCount: number,
): AnalyticsEvents["search"] {
  return {
    has_search_term: Boolean(criteria.q?.trim()),
    listing_type: criteria.listingType,
    city: criteria.city,
    bedrooms: criteria.bedrooms?.length ? [...criteria.bedrooms].sort().join(",") : undefined,
    min_price: criteria.minPrice,
    max_price: criteria.maxPrice,
    sort: criteria.sort?.toLowerCase(),
    near_me: criteria.lat !== undefined && criteria.lon !== undefined,
    filter_count: filterCount,
    result_count: resultCount,
    seller_type: criteria.sellerType
      ? (criteria.sellerType.toLowerCase() as "owner" | "agent")
      : undefined,
  };
}

/** The slot a home-page section was sold as, named like the backend's inventory. */
const SLOT_BY_SECTION: Record<string, string> = {
  takeover: "city_home_hero",
  hero: "city_home_hero",
  featured: "city_home_featured",
};

interface PromotedSectionLike {
  id: string;
  title: string;
  /** The seller's title, if present, is never sent (review W1-FE2-1). */
  listings: { id: string; propertyType?: string | null; price?: number | null }[];
}

/** GA4 promotion params for a paid home-page section on a city's page. */
export function promotionParams(section: PromotedSectionLike, city: string): PromotionParams {
  const slot = SLOT_BY_SECTION[section.id] ?? section.id;
  return {
    promotion_id: slot,
    promotion_name: section.title,
    creative_slot: section.id,
    location_id: city.toLowerCase(),
    items: section.listings.map((listing, index) => ({
      item_id: listing.id,
      item_category: listing.propertyType?.toLowerCase() ?? undefined,
      location_id: city.toLowerCase(),
      price: listing.price ?? undefined,
      index,
    })),
  };
}

// ------------------------------------------------------- purchase handoff

const PENDING_KEY = "nivas.analytics.pending-orders";

/**
 * The browser never sees a payment complete: the provider confirms it to the
 * server by webhook. So checkout remembers the order here, and the order page
 * reports `purchase` the first time it sees that order paid. Orders this
 * browser did not start are never reported, so history is not re-counted.
 */
export const pendingOrders = {
  remember(orderId: string) {
    const ids = pendingOrders.all();
    if (!ids.includes(orderId)) write([...ids, orderId].slice(-20));
  },
  /** True once per order: removes it as it answers. */
  take(orderId: string): boolean {
    const ids = pendingOrders.all();
    if (!ids.includes(orderId)) return false;
    write(ids.filter((id) => id !== orderId));
    return true;
  },
  all(): string[] {
    if (typeof window === "undefined") return [];
    try {
      const parsed = JSON.parse(window.localStorage.getItem(PENDING_KEY) ?? "[]");
      return Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : [];
    } catch {
      return [];
    }
  },
};

function write(ids: string[]) {
  try {
    window.localStorage.setItem(PENDING_KEY, JSON.stringify(ids));
  } catch {
    // Storage full or blocked: the purchase simply goes unreported.
  }
}

export type {
  AnalyticsEvents,
  CtaLocation,
  EventName,
  ItemListName,
  ListingItem,
  ListingParams,
  PageType,
  PlanItem,
  PromotionParams,
} from "./events";
