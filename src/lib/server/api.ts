import "server-only";

import { cache } from "react";

import type { PlaceCity, PlaceResolve, SeoListingDetail } from "@/lib/api/types-seo";

/**
 * The server's way to the API (tech-design §1.1). Every server page, route
 * handler, the proxy and fe2's `src/lib/placements/serve.ts` read through here.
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

/** Runtime, server only. Read per call so tests and `next start` can set it late. */
function baseUrl(): string {
  return (process.env.NIVAS_INTERNAL_API_BASE_URL ?? "http://localhost:8080").replace(/\/+$/, "");
}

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
  /** Propagated from the incoming request when the page is dynamic. */
  requestId?: string;
}

/** A failed upstream read that must not become a 200 page. */
export class UpstreamError extends Error {
  readonly status: number | null;
  readonly path: string;

  constructor(path: string, status: number | null, cause?: unknown) {
    // Path and status only: upstream bodies are never logged (tech-design §7.4).
    super(status === null ? `Upstream ${path} failed` : `Upstream ${path} answered ${status}`, {
      cause,
    });
    this.name = "UpstreamError";
    this.status = status;
    this.path = path;
  }
}

function requestHeaders(requestId?: string): Record<string, string> {
  const headers: Record<string, string> = { Accept: "application/json" };
  const key = process.env.NIVAS_INTERNAL_API_KEY;
  if (key) headers["X-Nivas-Edge-Key"] = key;
  if (requestId) headers["X-Request-Id"] = requestId;
  return headers;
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
    response = await fetch(`${baseUrl()}${path}`, {
      headers: requestHeaders(opts.requestId),
      next: { revalidate: opts.revalidate, tags: opts.tags },
      signal: AbortSignal.timeout(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    });
  } catch (error) {
    throw new UpstreamError(path, null, error);
  }

  if (response.status === 404 || response.status === 410) {
    return { ok: false, status: response.status, body: await readBody(response) };
  }
  if (!response.ok) {
    throw new UpstreamError(path, response.status);
  }

  const data = (await response.json()) as T;
  const lastModified = response.headers.get("Last-Modified") ?? undefined;
  return { ok: true, data, lastModified };
}

// -- entity getters: one request per render, shared by generateMetadata and the page --

/** The public SEO detail of a listing by its 8-character ref. 410 carries `GoneInfo`. */
export const getListing = cache(
  (ref: string): Promise<Fetched<SeoListingDetail>> =>
    serverGet<SeoListingDetail>(`/api/v1/seo/listings/${encodeURIComponent(ref)}`, {
      revalidate: 300,
      tags: [`listing:${ref}`],
    }),
);

/** The canonical city (and locality) for URL slugs; MOVED means answer with a 308. */
export const getPlace = cache(
  (city: string, locality?: string): Promise<Fetched<PlaceResolve>> => {
    const query = new URLSearchParams({ city });
    if (locality !== undefined) query.set("locality", locality);
    return serverGet<PlaceResolve>(`/api/v1/places/resolve?${query}`, {
      revalidate: 3600,
      tags: ["places"],
    });
  },
);

/** Active cities, sorted by name. */
export const getCities = cache(
  (): Promise<Fetched<PlaceCity[]>> =>
    serverGet<PlaceCity[]>("/api/v1/places/cities", { revalidate: 3600, tags: ["places"] }),
);
