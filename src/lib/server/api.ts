import "server-only";

import { cache } from "react";

import type { PropertySummary, SearchCriteria } from "@/lib/api/types";
import type {
  NearbyLocality,
  PlaceCity,
  Relaxations,
  PlaceResolve,
  SeoHomePage,
  SeoListingDetail,
  SeoSearchResponse,
  SitemapBucket,
  SitemapBucketsPage,
  SitemapListingIndex,
  SitemapListingShard,
  SeoPropertySummary,
  SearchStats,
} from "@/lib/api/types-seo";

import { apiBaseUrl, edgeHeaders, SLUG_PATTERN, UpstreamError } from "./upstream";
import { REF_PATTERN, searchQuery } from "@/lib/seo/urls";

/**
 * The server's way to the API (tech-design §1.1). Every server page, route
 * handler and fe2's `src/lib/placements/serve.ts` read through here; the proxy
 * shares the low-level pieces in `upstream.ts` (it can't import `server-only`).
 *
 * - Anonymous and cacheable: it sends the trusted edge key and a request id, and
 *   never `Authorization`, cookies or `X-Viewer-Id` (§3.0.1). One cached page is
 *   correct for every visitor.
 * - 404 and 410 are results, not errors, so a page can answer with the right
 *   status. Anything else non-2xx, or a timeout, throws `UpstreamError`, which
 *   reaches `error.tsx` as a 500: an upstream failure never renders a 200.
 * - Nothing is cached unless the caller says so: every call passes `revalidate`.
 *
 * Never import `src/lib/api/client.ts` from server code: it reads localStorage
 * and the browser's public base URL.
 */

export {
  ensureRequestId,
  requestIdFrom,
  REQUEST_ID_HEADER,
  ServerConfigError,
  UpstreamError,
} from "./upstream";

export const DEFAULT_TIMEOUT_MS = 3000;

export type Fetched<T> =
  | { ok: true; data: T; lastModified?: string }
  | { ok: false; status: 404 | 410; body?: unknown };

export interface ServerGetOptions {
  /** Seconds the data may be reused; 0 for a fresh read on every request. */
  revalidate: number;
  /** Cache tags (tech-design §1.5), e.g. `listing:{ref}`, `places`, `search`. */
  tags: string[];
  /** Abort after this many ms. Default 3000; the promoted serve call uses 500. */
  timeoutMs?: number;
  /**
   * Propagated from the incoming request when the page is dynamic: pass
   * `requestIdFrom(await headers())`. The proxy sets one on every request it sees.
   * Sent only on uncached reads (`revalidate: 0`): Next's data cache keys a
   * fetch on its headers, so an id on a cached read would make every read a miss.
   */
  requestId?: string;
}

async function readBody(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

/**
 * GET `path` (e.g. `/api/v1/seo/listings/k7m2x9qa`) from the API on behalf of
 * an anonymous visitor.
 */
export async function serverGet<T>(path: string, opts: ServerGetOptions): Promise<Fetched<T>> {
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}${path}`, {
      headers: edgeHeaders(opts.revalidate === 0 ? opts.requestId : undefined),
      next: { revalidate: opts.revalidate, tags: opts.tags },
      signal: AbortSignal.timeout(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS),
      // Never follow a redirect: the edge key would go with it to whatever host
      // a misconfigured upstream points at. Any 3xx is an upstream failure.
      redirect: "manual",
    });
  } catch (error) {
    if (error instanceof Error && error.name === "ServerConfigError") throw error;
    throw new UpstreamError(path, null, error);
  }

  if (response.status === 404 || response.status === 410) {
    return { ok: false, status: response.status, body: await readBody(response) };
  }
  if (!response.ok || response.type === "opaqueredirect") {
    throw new UpstreamError(path, response.status);
  }

  let data: T;
  try {
    data = (await response.json()) as T;
  } catch (error) {
    throw new UpstreamError(path, response.status, error);
  }
  const lastModified = response.headers.get("Last-Modified") ?? undefined;
  return { ok: true, data, lastModified };
}

// -- entity getters: one request per render, shared by generateMetadata and the page --

const NOT_FOUND = { ok: false, status: 404 } as const;

/**
 * For getters keyed by URL segments: a 400 `invalid_parameter` means the
 * segment was junk (a typo, a crawler guess), which is a 404 page, not a 500.
 */
async function getBySegment<T>(path: string, opts: ServerGetOptions): Promise<Fetched<T>> {
  try {
    return await serverGet<T>(path, opts);
  } catch (error) {
    if (error instanceof UpstreamError && error.status === 400) return NOT_FOUND;
    throw error;
  }
}

/**
 * The public SEO detail of a listing by its 8-character ref. 410 carries
 * `GoneInfo`. Anything that isn't a ref is a 404 without an API call.
 */
export const getListing = cache((ref: string): Promise<Fetched<SeoListingDetail>> => {
  if (!REF_PATTERN.test(ref)) return Promise.resolve(NOT_FOUND);
  return getBySegment<SeoListingDetail>(`/api/v1/seo/listings/${ref}`, {
    revalidate: 300,
    tags: [`listing:${ref}`],
  });
});

/**
 * The canonical city (and locality) for URL slugs; MOVED means answer with a
 * 308. Segments outside the slug grammar are a 404 without an API call (the
 * proxy has already lower-cased the path).
 */
export const getPlace = cache((city: string, locality?: string): Promise<Fetched<PlaceResolve>> => {
  if (!SLUG_PATTERN.test(city) || (locality !== undefined && !SLUG_PATTERN.test(locality))) {
    return Promise.resolve(NOT_FOUND);
  }
  const query = new URLSearchParams({ city });
  if (locality !== undefined) query.set("locality", locality);
  return getBySegment<PlaceResolve>(`/api/v1/places/resolve?${query}`, {
    revalidate: 3600,
    tags: ["places"],
  });
});

/** Active cities, sorted by name. */
export const getCities = cache(
  (): Promise<Fetched<PlaceCity[]>> =>
    serverGet<PlaceCity[]>("/api/v1/places/cities", { revalidate: 3600, tags: ["places"] }),
);

/** The all-India home rails (`GET /api/v1/home`): promoted hero, trending or recent. */
export const getHome = cache(
  (): Promise<Fetched<SeoHomePage>> => serverGet<SeoHomePage>("/api/v1/home", { revalidate: 300, tags: ["home"] }),
);

/** A city's home rails by canonical slug; 404 for a city not in the places directory. */
export const getCityHome = cache((citySlug: string): Promise<Fetched<SeoHomePage>> => {
  if (!SLUG_PATTERN.test(citySlug)) return Promise.resolve(NOT_FOUND);
  return getBySegment<SeoHomePage>(`/api/v1/home/${citySlug}`, {
    revalidate: 300,
    tags: ["home", `city:${citySlug}`],
  });
});

const searchByQuery = cache(
  (query: string): Promise<Fetched<SeoSearchResponse>> =>
    serverGet<SeoSearchResponse>(`/api/v1/search?${query}`, { revalidate: 300, tags: ["search"] }),
);

/**
 * The organic search a public page shows, anonymous and cached for 300 s.
 * Calls with equal criteria share one request per render.
 */
export function searchListings(criteria: SearchCriteria): Promise<Fetched<SeoSearchResponse>> {
  return searchByQuery(searchQuery(criteria).toString());
}

/** At most 50 pages of 1,000 buckets; past that the roll-up is a partial count. */
export const MAX_BUCKET_PAGES = 50;

/**
 * Every sitemap bucket (§3.4), following the cursor. The web rolls them up into
 * city, locality and landing counts (`src/lib/seo/indexability.ts`).
 *
 * A page that fails throws (wave-1 review W1-FE1-8): a partial roll-up would
 * serve sitemaps with cities and landings missing, so the sitemap answers 5xx
 * instead and crawlers come back. Running past MAX_BUCKET_PAGES is logged; it
 * means the landings sitemap needs sharding.
 */
export const getSitemapBuckets = cache(async (): Promise<SitemapBucket[]> => {
  const buckets: SitemapBucket[] = [];
  let after: string | null = null;
  for (let page = 0; page < MAX_BUCKET_PAGES; page += 1) {
    const query: string = after ? `?after=${encodeURIComponent(after)}` : "";
    const result: Fetched<SitemapBucketsPage> = await serverGet<SitemapBucketsPage>(
      `/api/v1/seo/sitemap/buckets${query}`,
      { revalidate: 900, tags: ["sitemap"] },
    );
    if (!result.ok) throw new UpstreamError(`/api/v1/seo/sitemap/buckets (page ${page + 1})`, result.status);
    buckets.push(...(result.data.buckets ?? []));
    after = result.data.after;
    if (!after) return buckets;
  }
  console.warn(`[sitemap] more than ${MAX_BUCKET_PAGES} bucket pages; the roll-up is partial`);
  return buckets;
});

/** The listing sitemap's shard index (§3.3); empty shards are omitted. */
export const getSitemapListingIndex = cache(
  (): Promise<Fetched<SitemapListingIndex>> =>
    serverGet<SitemapListingIndex>("/api/v1/seo/sitemap/listings", { revalidate: 900, tags: ["sitemap"] }),
);

/** One shard of ACTIVE listings; 404 for a shard that doesn't exist. */
export const getSitemapListingShard = cache((shard: number): Promise<Fetched<SitemapListingShard>> => {
  if (!Number.isInteger(shard) || shard < 0) return Promise.resolve(NOT_FOUND);
  return serverGet<SitemapListingShard>(`/api/v1/seo/sitemap/listings/${shard}`, { revalidate: 900, tags: ["sitemap"] });
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The similar-homes budget: the rail is below the fold and optional (FE1-11). */
export const SIMILAR_TIMEOUT_MS = 1000;

/**
 * Similar homes for a listing (BE2-17): ACTIVE, same city and listing type,
 * never the listing itself. `[]` for an unknown listing; throws on failure or
 * after 1 s, and the rail then simply isn't shown.
 */
export const getSimilar = cache(async (listingId: string): Promise<SeoPropertySummary[]> => {
  if (!UUID.test(listingId)) return [];
  const result = await serverGet<(PropertySummary & SeoPropertySummary)[]>(
    `/api/v1/properties/${listingId.toLowerCase()}/similar?size=8`,
    { revalidate: 300, tags: [`similar:${listingId.toLowerCase()}`], timeoutMs: SIMILAR_TIMEOUT_MS },
  );
  return result.ok && Array.isArray(result.data) ? result.data : [];
});

/** The guide sections are secondary: a slow stats call must not hold the hub (FE1-14). */
export const GUIDE_TIMEOUT_MS = 1500;

/**
 * Live numbers for a city or locality guide (BE2-23, `max-age=600`). Null for
 * an unknown place; throws on failure, and the hub then renders without its
 * guide.
 */
export const getSearchStats = cache(async (citySlug: string, localitySlug?: string): Promise<SearchStats | null> => {
  if (!SLUG_PATTERN.test(citySlug) || (localitySlug !== undefined && !SLUG_PATTERN.test(localitySlug))) return null;
  const query = new URLSearchParams({ citySlug });
  if (localitySlug !== undefined) query.set("localitySlug", localitySlug);
  const result = await getBySegment<SearchStats>(`/api/v1/search/stats?${query}`, {
    revalidate: 600,
    tags: ["search", `stats:${citySlug}`],
    timeoutMs: GUIDE_TIMEOUT_MS,
  });
  return result.ok ? result.data : null;
});

/** Localities nearest to one (by centroid, same city; BE2-23, `max-age=3600`). Throws on failure. */
export const getNearbyLocalities = cache(async (localitySlug: string): Promise<NearbyLocality[]> => {
  if (!SLUG_PATTERN.test(localitySlug)) return [];
  const query = new URLSearchParams({ localitySlug, size: "6" });
  const result = await getBySegment<NearbyLocality[]>(`/api/v1/search/nearby-localities?${query}`, {
    revalidate: 3600,
    tags: ["places"],
    timeoutMs: GUIDE_TIMEOUT_MS,
  });
  return result.ok && Array.isArray(result.data) ? result.data : [];
});

/** Landings and hubs ask for relaxations below this many results (FE1-16). */
export const RELAX_BELOW = 5;

/**
 * Ways to widen a thin search (BE2-24, `max-age=60`): filters to drop, a 20 %
 * wider budget, nearby localities, each with its count. Throws on failure;
 * callers render without the help.
 */
export const getRelaxations = cache(
  (query: string): Promise<Relaxations | null> =>
    serverGet<Relaxations>(`/api/v1/search/relaxations?${query}`, {
      revalidate: 60,
      tags: ["search"],
      timeoutMs: GUIDE_TIMEOUT_MS,
    }).then((result) => (result.ok ? result.data : null)),
);

/** `getRelaxations` for criteria (paging and sort dropped, so equal searches share a request). */
export function relaxationsFor(criteria: SearchCriteria): Promise<Relaxations | null> {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { page: _page, size: _size, sort: _sort, ...rest } = criteria;
  return getRelaxations(searchQuery(rest).toString());
}
