import type { SearchCriteria } from "@/lib/api/types";
import { formatNumber, formatPrice, humanise } from "@/lib/format";
import { describeSearch, hasActiveFilters, localityNameFromSlug } from "@/lib/search-params";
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

/** Ten or more digits with no letter between them, or a + and a country code. */
const PHONE_LIKE = /(?:\p{Nd}[^\p{L}\p{Nd}]*){10}|\+\s*\p{Nd}{2}/u;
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
  const href = searchPathFor(kept);
  const others = readRecentSearches().filter((recent) => sameKey(recent.href) !== sameKey(href));
  try {
    window.localStorage.setItem(
      KEY,
      JSON.stringify([{ label: labelFor(kept), href }, ...others].slice(0, MAX_RECENT)),
    );
  } catch {
    // Storage blocked or full: the search itself still runs.
  }
}

/** The same for searches that differ only in capitals or in the order their filters were ticked. */
function sameKey(href: string): string {
  return [...new URLSearchParams(href.split("?")[1].toLowerCase())]
    .map(([name, value]) => `${name}=${value.split(",").sort()}`)
    .sort()
    .join("&");
}

/** The search in words, with the filters its page heading leaves out: they are applied again too. */
function labelFor(criteria: SearchCriteria): string {
  const { city, localitySlugs, propertyTypes, minAreaSqft, maxAreaSqft, furnishing, sellerType, amenities } = criteria;
  const area = [minAreaSqft, maxAreaSqft].map((sqft) => sqft !== undefined && formatNumber(sqft));
  return [
    describeSearch(criteria, formatPrice),
    // The heading names the first and counts the others.
    localitySlugs &&
      localitySlugs.length > 2 &&
      localitySlugs.slice(1).map((slug) => localityNameFromSlug(slug, city)).join(", "),
    propertyTypes && propertyTypes.length > 1 && propertyTypes.map(humanise).join(" or "),
    area[0] && area[1]
      ? `${area[0]} to ${area[1]} sq.ft`
      : area[0]
        ? `from ${area[0]} sq.ft`
        : area[1] && `up to ${area[1]} sq.ft`,
    furnishing?.map(humanise).join(" or "),
    sellerType && `${humanise(sellerType)} only`,
    amenities?.map(humanise).join(", "),
  ]
    .filter(Boolean)
    .join(" · ");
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
