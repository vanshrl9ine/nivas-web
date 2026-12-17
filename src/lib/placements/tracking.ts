/**
 * Counting promoted slots in the browser (PL-8, PL-9, §3.11): GA
 * `view_promotion` / `select_promotion`, the server beacon, and the click
 * record for lead attribution. Client-safe; no React.
 *
 * - A page view is one URL (path and query). Each slot is counted at most once
 *   per page view; a new URL (a client navigation, a new filter) is a new page
 *   view with a new random id, as the server de-duplicates on it.
 * - Beacon events are batched (≤ 10 per request, §3.11) and sent with
 *   `keepalive`; a click is sent at once, so navigating away doesn't lose it.
 * - A failed beacon is dropped: counts under-report, never over-report.
 */

import { track } from "@/lib/analytics";
import type { PromotionParams } from "@/lib/analytics/events";
import { promotionApi } from "@/lib/api/endpoints";
import type { PromotionEventType } from "@/lib/api/types";
import type { PromotedServeItem, PromotedSurface } from "@/lib/api/types-seo";

import { recordPromotedClick } from "./attribution";

/** What each surface is called in GA reports (`promotion_name`, PL-8). */
export const SURFACE_NAMES: Record<PromotedSurface, string> = {
  SEARCH_TOP: "Top of search",
  LOCALITY_TOP: "Top of locality",
  SEARCH_SIDEBAR: "Search spotlight",
  SIMILAR_RAIL: "Similar homes",
  ALERT_EMAIL: "Alert sponsor",
  CITY_HOME_HERO: "City home hero",
  CITY_HOME_FEATURED: "City home featured",
  NATIONAL_HOME_HERO: "National home hero",
};

/** Max events per beacon request (§3.11). */
export const MAX_EVENTS_PER_BEACON = 10;
/** How long impressions wait for company before they are sent. */
export const BEACON_FLUSH_MS = 1000;

/**
 * GA4 promotion params for one slot (PL-8): `promotion_id` the surface code,
 * `promotion_name` its name, `creative_slot` the slot (`search_top_1`),
 * `location_id` the locality slug on LOCALITY_TOP and the city slug otherwise,
 * `items` the listing. Ids, slugs, enums and numbers only: never the seller's
 * title or any other free text (review W1-FE2-1).
 */
export function promotedGaParams(item: PromotedServeItem, position: number): PromotionParams {
  const listing = item.listing;
  const location =
    (item.surface === "LOCALITY_TOP" ? listing.localitySlug : null) ??
    listing.citySlug ??
    undefined;
  return {
    promotion_id: item.surface,
    promotion_name: SURFACE_NAMES[item.surface] ?? item.surface,
    creative_slot: item.creativeSlot,
    location_id: location ?? undefined,
    items: [
      {
        item_id: listing.id,
        item_category: listing.propertyType?.toLowerCase(),
        location_id: location ?? undefined,
        price: listing.price ?? undefined,
        index: Math.max(0, position - 1),
      },
    ],
  };
}

// ------------------------------------------------------------------ page views

interface PageViewState {
  key: string;
  id: string;
  seen: Set<string>;
}

let pageView: PageViewState | null = null;

function randomId(): string {
  const cryptoApi = typeof globalThis.crypto !== "undefined" ? globalThis.crypto : undefined;
  if (cryptoApi?.randomUUID) return cryptoApi.randomUUID();
  // RFC 4122 v4 from getRandomValues, for older browsers.
  const bytes = new Uint8Array(16);
  if (cryptoApi?.getRandomValues) cryptoApi.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function currentUrlKey(): string {
  if (typeof window === "undefined") return "";
  return window.location.pathname + window.location.search;
}

/** The page view in progress; a new URL starts a new one (and flushes the old one's events). */
export function currentPageView(key: string = currentUrlKey()): PageViewState {
  if (!pageView || pageView.key !== key) {
    if (pageView) flush();
    pageView = { key, id: randomId(), seen: new Set() };
  }
  return pageView;
}

// ---------------------------------------------------------------------- beacon

interface QueuedEvent {
  pageViewId: string;
  token: string;
  type: PromotionEventType;
}

let queue: QueuedEvent[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let listening = false;

function listenForPageHide(): void {
  if (listening || typeof window === "undefined") return;
  listening = true;
  // The last chance to send what is queued before the page goes away.
  window.addEventListener("pagehide", () => flush());
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flush();
    });
  }
}

/** Sends everything queued, one request per page view and per 10 events. */
export function flush(): void {
  if (flushTimer !== null) clearTimeout(flushTimer);
  flushTimer = null;
  const pending = queue;
  queue = [];
  const byPageView = new Map<string, QueuedEvent[]>();
  for (const event of pending) {
    const list = byPageView.get(event.pageViewId) ?? [];
    list.push(event);
    byPageView.set(event.pageViewId, list);
  }
  for (const [pageViewId, events] of byPageView) {
    for (let i = 0; i < events.length; i += MAX_EVENTS_PER_BEACON) {
      const batch = events.slice(i, i + MAX_EVENTS_PER_BEACON);
      promotionApi
        .sendEvents({ pageViewId, events: batch.map(({ token, type }) => ({ token, type })) })
        .catch(() => {
          // Dropped on purpose: a lost beacon under-counts; retrying could double-count.
        });
    }
  }
}

function enqueue(event: QueuedEvent, now: boolean): void {
  listenForPageHide();
  queue.push(event);
  if (now || queue.length >= MAX_EVENTS_PER_BEACON) {
    flush();
  } else if (flushTimer === null) {
    flushTimer = setTimeout(flush, BEACON_FLUSH_MS);
  }
}

function slotKey(item: PromotedServeItem): string {
  return `${item.placementId}|${item.creativeSlot}`;
}

/** A viewable impression: GA and the beacon, at most once per slot per page view. */
export function recordImpression(item: PromotedServeItem, position: number): boolean {
  const view = currentPageView();
  const key = slotKey(item);
  if (view.seen.has(key)) return false;
  view.seen.add(key);
  track("view_promotion", promotedGaParams(item, position));
  enqueue({ pageViewId: view.id, token: item.impressionToken, type: "IMPRESSION" }, false);
  return true;
}

/** A click: GA, the beacon at once, and the token kept 30 min for an enquiry or reveal. */
export function recordClick(item: PromotedServeItem, position: number): void {
  const view = currentPageView();
  track("select_promotion", promotedGaParams(item, position));
  recordPromotedClick(item.listing.id, item.impressionToken);
  enqueue({ pageViewId: view.id, token: item.impressionToken, type: "CLICK" }, true);
}

/** Test hook: forget page views and drop anything queued. */
export function resetPromotionTracking(): void {
  if (flushTimer !== null) clearTimeout(flushTimer);
  flushTimer = null;
  queue = [];
  pageView = null;
}
