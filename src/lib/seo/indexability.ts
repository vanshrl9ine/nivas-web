import type { SitemapBucket } from "@/lib/api/types-seo";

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
