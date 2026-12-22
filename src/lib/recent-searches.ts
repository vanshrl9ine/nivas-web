import type { SearchCriteria } from "@/lib/api/types";
import { formatPrice } from "@/lib/format";
import { describeSearch, hasActiveFilters } from "@/lib/search-params";
import { searchPathFor } from "@/lib/seo/urls";

/**
 * The last few searches made in this browser, offered again when the search
 * box is empty. They are never sent anywhere, and are removed on sign-out.
 */
export interface RecentSearch {
  label: string;
  /** The search as a `/search?…` path. */
  href: string;
}

const KEY = "nivas.recentSearches";
const MAX_RECENT = 5;

/** Ten or more digits however they are spaced, or a + and a country code. */
const PHONE_LIKE = /(?:\p{Nd}[\s().-]*){10}|\+\s*\p{Nd}{2}/u;
const EMAIL_LIKE = /\S@\S|\S\s*@\s*\S+\.\S/;

/** True when a text may be somebody's phone number or email address. */
export function looksPersonal(text: string): boolean {
  return PHONE_LIKE.test(text) || EMAIL_LIKE.test(text);
}

/** Newest first. Empty when there are none, or the browser blocks storage. */
export function readRecentSearches(): RecentSearch[] {
  try {
    const stored: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(stored) ? stored.filter(isRecentSearch).slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

export function rememberSearch(criteria: SearchCriteria): void {
  const kept: SearchCriteria = {
    ...criteria,
    // Not where the person was standing, nor where they were in the results.
    lat: undefined,
    lon: undefined,
    radiusKm: undefined,
    polygon: undefined,
    sort: undefined,
    page: undefined,
    size: undefined,
  };
  if (!hasActiveFilters(kept)) return;
  if ([kept.q, kept.city, ...(kept.localitySlugs ?? [])].some((text) => text && looksPersonal(text))) {
    return;
  }
  const label = describeSearch(kept, formatPrice);
  const others = readRecentSearches().filter((recent) => recent.label !== label);
  try {
    window.localStorage.setItem(
      KEY,
      JSON.stringify([{ label, href: searchPathFor(kept) }, ...others].slice(0, MAX_RECENT)),
    );
  } catch {
    // Storage blocked or full: the search itself still runs.
  }
}

export function clearRecentSearches(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Storage blocked: nothing was kept.
  }
}

function isRecentSearch(value: unknown): value is RecentSearch {
  const { label, href } = (value ?? {}) as Partial<RecentSearch>;
  return typeof label === "string" && typeof href === "string" && href.startsWith("/search?");
}
