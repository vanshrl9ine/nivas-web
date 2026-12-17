import type { SitemapBucket } from "@/lib/api/types-seo";

import { BHK_GROUPS, bhkFor, COMMERCIAL_GROUPS, groupsForPropertyType, type LandingCriteria } from "./facets";
import { laterOf } from "./sitemap-xml";
import { cityPath, isSlug, landingPath, localityPath } from "./urls";

/**
 * Index thresholds (DEC-09, tech-design §3.3): a city hub is indexable with at
 * least one active listing; a locality hub or a landing with at least three.
 * Below that the page is `noindex, follow` and stays out of the sitemaps.
 */
export const CITY_MIN_INDEXABLE = 1;
export const MIN_INDEXABLE = 3;

export function isCityIndexable(activeCount: number): boolean {
  return activeCount >= CITY_MIN_INDEXABLE;
}

export function isListIndexable(activeCount: number): boolean {
  return activeCount >= MIN_INDEXABLE;
}

/**
 * Active listings per city from the sitemap buckets (§3.4). Each listing is in
 * exactly one bucket: `localitySlug` null means the listing has no locality,
 * so a city's count is the sum of all of its buckets.
 */
export function cityCounts(buckets: readonly SitemapBucket[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const bucket of buckets) {
    if (!Number.isFinite(bucket.count) || bucket.count <= 0) continue;
    counts.set(bucket.citySlug, (counts.get(bucket.citySlug) ?? 0) + bucket.count);
  }
  return counts;
}

/** One indexable hub or landing with its active count and latest content change. */
export interface IndexablePage {
  path: string;
  count: number;
  lastmod: string | null;
}

function addTo(pages: Map<string, IndexablePage>, path: string | null, bucket: SitemapBucket): void {
  if (!path) return;
  const page = pages.get(path) ?? { path, count: 0, lastmod: null };
  page.count += bucket.count;
  page.lastmod = laterOf(page.lastmod, bucket.lastModified);
  pages.set(path, page);
}

function usable(buckets: readonly SitemapBucket[], activeCities: ReadonlySet<string>): SitemapBucket[] {
  return buckets.filter(
    (bucket) => Number.isFinite(bucket.count) && bucket.count > 0 && activeCities.has(bucket.citySlug) && isSlug(bucket.citySlug),
  );
}

function sorted(pages: Map<string, IndexablePage>, min: number): IndexablePage[] {
  return [...pages.values()].filter((page) => page.count >= min).sort((a, b) => a.path.localeCompare(b.path));
}

/** City hubs with at least one active listing, in active (launch) cities only. */
export function indexableCities(buckets: readonly SitemapBucket[], activeCities: ReadonlySet<string>): IndexablePage[] {
  const pages = new Map<string, IndexablePage>();
  for (const bucket of usable(buckets, activeCities)) addTo(pages, cityPath(bucket.citySlug), bucket);
  return sorted(pages, CITY_MIN_INDEXABLE);
}

/** Locality hubs with at least three active listings. */
export function indexableLocalities(buckets: readonly SitemapBucket[], activeCities: ReadonlySet<string>): IndexablePage[] {
  const pages = new Map<string, IndexablePage>();
  for (const bucket of usable(buckets, activeCities)) {
    if (bucket.localitySlug && isSlug(bucket.localityUrlSlug)) {
      addTo(pages, localityPath(bucket.citySlug, bucket.localityUrlSlug), bucket);
    }
  }
  return sorted(pages, MIN_INDEXABLE);
}

/**
 * Every rent/buy landing (city and locality level, with and without a BHK)
 * that has at least three active listings. A bucket counts towards each
 * landing whose search would return its listings, exactly as the landing
 * page searches (`landingSearchCriteria`): its groups, its BHK (4 = 4+) and
 * the all-BHK variant, and the owner-only variant for OWNER buckets.
 * Commercial landings (`office-spaces`, `shops`, FE1-23) are included on the
 * same threshold; they have no BHK and no by-owner variant (the grammar has
 * none), and commercial detail pages stay out of the listing sitemap.
 */
export function indexableLandings(
  buckets: readonly SitemapBucket[],
  activeCities: ReadonlySet<string>,
): IndexablePage[] {
  const pages = new Map<string, IndexablePage>();
  for (const bucket of usable(buckets, activeCities)) {
    const bhk = bhkFor(bucket.bedrooms);
    const places = [null, bucket.localitySlug && isSlug(bucket.localityUrlSlug) ? bucket.localityUrlSlug : null];
    // `-by-owner` landings (FE1-13) count OWNER buckets only; null seller type is unknown, not an owner.
    const owners = bucket.sellerType === "OWNER" ? [false, true] : [false];
    for (const group of groupsForPropertyType(bucket.propertyType, bucket.listingType)) {
      const sizes = bhk !== null && BHK_GROUPS.includes(group) ? [null, bhk] : [null];
      for (const localityUrlSlug of new Set(places)) {
        for (const bedrooms of sizes) {
          for (const byOwner of COMMERCIAL_GROUPS.includes(group) ? [false] : owners) {
            const criteria: LandingCriteria = {
              listingType: bucket.listingType,
              group,
              bedrooms,
              citySlug: bucket.citySlug,
              localityUrlSlug,
              byOwner,
            };
            addTo(pages, landingPath(criteria), bucket);
          }
        }
      }
    }
  }
  return sorted(pages, MIN_INDEXABLE);
}
