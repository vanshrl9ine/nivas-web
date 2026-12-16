import type { PromotedParams, SearchCriteria } from "@/lib/api/types";
import type {
  PromotedServeItem,
  PromotedServeResponse,
  ServableSurface,
} from "@/lib/api/types-seo";

/** PL-6 below 768 px: promoted cards before organic result #1. */
export const MOBILE_TOP_BEFORE_RESULTS = 2;
/** PL-6 below 768 px: the third promoted card follows organic result #5. */
export const MOBILE_THIRD_AFTER = 5;
/** PL-6 below 1024 px: the spotlight follows organic result #8. */
export const INLINE_SPOTLIGHT_AFTER = 8;

/**
 * The surfaces `/search` asks for (F-02, F-03, F-04): none without a city
 * (national search shows no promotion); page 1 gets the top slots, with
 * LOCALITY_TOP only when exactly one locality is filtered; every page gets
 * the spotlight.
 */
export function searchSurfaces(criteria: SearchCriteria): ServableSurface[] {
  if (!criteria.city) return [];
  const surfaces: ServableSurface[] = [];
  if ((criteria.page ?? 0) === 0) {
    if (criteria.localitySlugs?.length === 1) surfaces.push("LOCALITY_TOP");
    surfaces.push("SEARCH_TOP");
  }
  surfaces.push("SEARCH_SIDEBAR");
  return surfaces;
}

/** The serve request for this search, or null when it shows no promotion. */
export function searchPromotedParams(criteria: SearchCriteria): PromotedParams | null {
  const surfaces = searchSurfaces(criteria);
  if (surfaces.length === 0) return null;
  const { sort, page, size, ...rest } = criteria;
  void sort;
  void page;
  void size;
  return { ...rest, surfaces };
}

export interface SearchPromotedLayout {
  /** Above the organic results at every width. */
  above: PromotedServeItem[];
  /** Above the results from 768 px; after organic #`thirdAfter` below that. */
  third: PromotedServeItem | null;
  /** The organic result (1-based) the third card follows on phones. */
  thirdAfter: number;
  /** In its own column from 1024 px; after organic #`spotlightAfter` below that. */
  spotlight: PromotedServeItem | null;
  spotlightAfter: number;
}

/**
 * Where each promoted item goes on a page of `organicCount` results (PL-6).
 * With fewer organic results than a slot's position, the slot follows the
 * last one rather than vanishing. No organic results, no promotion: an empty
 * search is not a place for an advert.
 */
export function layoutSearchPromoted(
  promoted: PromotedServeResponse | null,
  organicCount: number,
): SearchPromotedLayout {
  const none: SearchPromotedLayout = {
    above: [],
    third: null,
    thirdAfter: MOBILE_THIRD_AFTER,
    spotlight: null,
    spotlightAfter: INLINE_SPOTLIGHT_AFTER,
  };
  if (!promoted || organicCount === 0) return none;
  return {
    above: promoted.top.slice(0, MOBILE_TOP_BEFORE_RESULTS),
    third: promoted.top[MOBILE_TOP_BEFORE_RESULTS] ?? null,
    thirdAfter: Math.min(MOBILE_THIRD_AFTER, organicCount),
    spotlight: promoted.sidebar[0] ?? null,
    spotlightAfter: Math.min(INLINE_SPOTLIGHT_AFTER, organicCount),
  };
}
