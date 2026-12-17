import type { SearchCriteria } from "@/lib/api/types";
import type { Relaxations } from "@/lib/api/types-seo";
import { listingPriceText } from "@/lib/seo/listing-text";

/**
 * Pure helpers behind `GetAlertsButton` and `NoResultsHelp` (FE1-16, F-18).
 */

/** Paging and sort are how a list is shown, not what an alert watches. */
export function alertCriteria(criteria: SearchCriteria): SearchCriteria {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { page: _page, size: _size, sort: _sort, ...rest } = criteria;
  return Object.fromEntries(
    Object.entries(rest).filter(([, value]) => value !== undefined && value !== null && value !== "" && !(Array.isArray(value) && value.length === 0)),
  ) as SearchCriteria;
}

/** GA `saved_search_created.filter_count`: the filters set beyond the place. */
export function filterCount(criteria: SearchCriteria): number {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { city: _city, q: _q, ...filters } = alertCriteria(criteria);
  return Object.keys(filters).length;
}

/** A search the visitor asked for before signing in, created when they come back. */
export interface PendingAlert {
  /** The page it was asked on; only that page creates it. */
  path: string;
  source: string;
  name: string;
  criteria: SearchCriteria;
  frequency: string;
  at: number;
}

export const PENDING_ALERT_KEY = "nivas.pendingAlert";
/** A pending alert older than this is dropped, not created. */
export const PENDING_ALERT_TTL_MS = 30 * 60 * 1000;

export function parsePendingAlert(raw: string | null, path: string, now: number): PendingAlert | null {
  if (!raw) return null;
  try {
    const pending = JSON.parse(raw) as PendingAlert;
    if (pending?.path !== path || typeof pending.at !== "number" || now - pending.at > PENDING_ALERT_TTL_MS) return null;
    if (typeof pending.name !== "string" || typeof pending.criteria !== "object" || pending.criteria === null) return null;
    return pending;
  } catch {
    return null;
  }
}

export interface HelpChip {
  /** Stable key, e.g. "remove:bedrooms", "widen", "locality:bengaluru-hsr-layout". */
  key: string;
  label: string;
  count: number;
  criteria: SearchCriteria;
}

const REMOVABLE: ReadonlySet<string> = new Set([
  "bedrooms",
  "propertyTypes",
  "furnishing",
  "amenities",
  "sellerType",
  "minPrice",
  "maxPrice",
  "minAreaSqft",
  "maxAreaSqft",
  "localitySlugs",
]);

/**
 * The chips a thin result offers, each with the criteria it leads to and the
 * count the API promised for them: drop one filter, widen the budget by 20 %,
 * or the same search in a nearby locality. Filters the API names but the
 * page can't drop are left out.
 */
export function helpChips(relaxations: Relaxations, criteria: SearchCriteria): HelpChip[] {
  const base = alertCriteria(criteria);
  const chips: HelpChip[] = [];
  for (const filter of relaxations.removeFilters ?? []) {
    if (!REMOVABLE.has(filter.param) || filter.count <= 0) continue;
    const next = { ...base } as Record<string, unknown>;
    delete next[filter.param];
    chips.push({ key: `remove:${filter.param}`, label: `Without ${filter.label}`, count: filter.count, criteria: next as SearchCriteria });
  }
  const widen = relaxations.widenBudget;
  if (widen && widen.count > 0 && widen.maxPrice > 0) {
    const listingType = base.listingType ?? "SALE";
    chips.push({
      key: "widen",
      label: `Widen budget to ${listingPriceText(widen.maxPrice, listingType)}`,
      count: widen.count,
      criteria: { ...base, maxPrice: widen.maxPrice },
    });
  }
  for (const locality of relaxations.nearbyLocalities ?? []) {
    if (locality.count <= 0) continue;
    chips.push({
      key: `locality:${locality.slug}`,
      label: locality.name,
      count: locality.count,
      criteria: { ...base, localitySlugs: [locality.slug] },
    });
  }
  return chips;
}
