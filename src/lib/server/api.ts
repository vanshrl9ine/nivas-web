import "server-only";

import { cache } from "react";

import type { PlaceCity, PlaceResolve, SeoListingDetail } from "@/lib/api/types-seo";

import { apiBaseUrl, edgeHeaders, SLUG_PATTERN, UpstreamError } from "./upstream";
import { REF_PATTERN } from "@/lib/seo/urls";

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
