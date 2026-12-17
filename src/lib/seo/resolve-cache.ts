import type { GoneInfo, ListingResolve } from "@/lib/api/types-seo";
import { apiBaseUrl, edgeHeaders, SLUG_PATTERN as SLUG } from "@/lib/server/upstream";

import { REF_PATTERN } from "./urls";

/**
 * The proxy's listing resolver (tech-design §2.5): `GET /seo/listings/resolve`
 * with the edge key and a 500 ms budget, behind an in-process LRU of 10,000
 * entries. LIVE is kept 60 s, GONE and NOT_FOUND 300 s (§1.5), so a closed
 * listing turns into a 410 within a minute even while its page is cached.
 * Failures are never cached and never thrown: the caller lets the page decide.
 */

export type ResolveOutcome = ListingResolve | { state: "NOT_FOUND" };

export type ResolveKey = { ref: string } | { id: string };

export const RESOLVE_TIMEOUT_MS = 500;
export const LIVE_TTL_MS = 60_000;
export const GONE_TTL_MS = 300_000;
export const MAX_ENTRIES = 10_000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

interface Entry<T> {
  value: T;
  expiresAt: number;
}

/** Listing answers: LIVE for 60 s, GONE and NOT_FOUND for 300 s. */
const listingTtl = (value: { state: string }) => (value.state === "LIVE" ? LIVE_TTL_MS : GONE_TTL_MS);

/**
 * A small LRU with a per-entry expiry; a Map keeps insertion order. Holds
 * listing answers by default; the place resolver keeps its own (`ttl`).
 */
export class ResolveCache<T extends { state: string } = ResolveOutcome> {
  private readonly entries = new Map<string, Entry<T>>();

  constructor(
    private readonly options: { maxEntries?: number; now?: () => number; ttl?: (value: T) => number } = {},
  ) {}

  private now(): number {
    return (this.options.now ?? Date.now)();
  }

  get size(): number {
    return this.entries.size;
  }

  get(key: string): T | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= this.now()) {
      this.entries.delete(key);
      return undefined;
    }
    // Refresh recency.
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  set(key: string, value: T): void {
    const ttl = (this.options.ttl ?? listingTtl)(value);
    this.entries.delete(key);
    this.entries.set(key, { value, expiresAt: this.now() + ttl });
    const max = this.options.maxEntries ?? MAX_ENTRIES;
    while (this.entries.size > max) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }

  clear(): void {
    this.entries.clear();
  }
}

export function cacheKey(key: ResolveKey): string {
  return "ref" in key ? `ref:${key.ref}` : `id:${key.id}`;
}

/** Only answers whose fields are safe to put in a Location header are used. */
function parseResolve(body: unknown): ListingResolve | null {
  if (!body || typeof body !== "object") return null;
  const value = body as Partial<ListingResolve> & Record<string, unknown>;
  if (value.state !== "LIVE" && value.state !== "GONE") return null;
  if (typeof value.ref !== "string" || !REF_PATTERN.test(value.ref)) return null;
  if (typeof value.slug !== "string" || !SLUG.test(value.slug)) return null;
  if (typeof value.citySlug !== "string" || !SLUG.test(value.citySlug)) return null;
  return value as ListingResolve;
}

/** The 410 page's input from a GONE resolve (same fields as the detail's 410 body). */
export function goneInfoFrom(resolved: Extract<ListingResolve, { state: "GONE" }>): GoneInfo {
  return {
    code: "listing_gone",
    ref: resolved.ref,
    slug: resolved.slug,
    status: resolved.status,
    closedAt: resolved.closedAt ?? null,
    citySlug: resolved.citySlug,
    localityUrlSlug: resolved.localityUrlSlug ?? null,
    listingType: resolved.listingType,
    propertyType: resolved.propertyType,
    bedrooms: resolved.bedrooms ?? null,
  };
}

export interface ResolveOptions {
  requestId?: string;
  /** Skip the cached answer (W1-FE1-2: before a slug-mismatch 301); the fresh answer is cached. */
  fresh?: boolean;
  cache?: ResolveCache;
  timeoutMs?: number;
  /** Logs one line per failure: request id and reason only. */
  warn?: (message: string) => void;
}

const sharedCache = new ResolveCache();
const inFlight = new Map<string, Promise<ResolveOutcome | null>>();

async function fetchResolve(key: ResolveKey, options: ResolveOptions): Promise<ResolveOutcome | null> {
  const warn = options.warn ?? ((message: string) => console.warn(message));
  const query = "ref" in key ? `ref=${encodeURIComponent(key.ref)}` : `id=${encodeURIComponent(key.id)}`;
  const path = `/api/v1/seo/listings/resolve?${query}`;
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}${path}`, {
      headers: edgeHeaders(options.requestId),
      cache: "no-store",
      // The edge key must not follow a redirect off our API.
      redirect: "manual",
      signal: AbortSignal.timeout(options.timeoutMs ?? RESOLVE_TIMEOUT_MS),
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    const reason = name === "TimeoutError" ? "timeout" : name === "ServerConfigError" ? "server not configured" : "unreachable";
    warn(`[proxy] request=${options.requestId ?? "-"} listing resolve failed: ${reason}`);
    return null;
  }
  // Unknown, never published, or a malformed ref/id: the page answers 404.
  if (response.status === 404 || response.status === 400) return { state: "NOT_FOUND" };
  if (!response.ok || response.type === "opaqueredirect") {
    warn(`[proxy] request=${options.requestId ?? "-"} listing resolve failed: status ${response.status}`);
    return null;
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  const resolved = parseResolve(body);
  if (!resolved) {
    warn(`[proxy] request=${options.requestId ?? "-"} listing resolve failed: unexpected body`);
    return null;
  }
  return resolved;
}

/**
 * LIVE, GONE or NOT_FOUND for a ref or a legacy id; null when the resolver
 * failed (timeout, 5xx, unexpected body), which the proxy treats as "let the
 * page decide". Concurrent lookups of one key share a request.
 */
export async function resolveListing(key: ResolveKey, options: ResolveOptions = {}): Promise<ResolveOutcome | null> {
  if ("ref" in key && !REF_PATTERN.test(key.ref)) return { state: "NOT_FOUND" };
  if ("id" in key && !UUID.test(key.id)) return { state: "NOT_FOUND" };

  const cache = options.cache ?? sharedCache;
  const k = cacheKey(key);
  const hit = options.fresh ? undefined : cache.get(k);
  if (hit) return hit;

  // A fresh lookup may share only another fresh lookup's request.
  const flight = options.fresh ? `fresh:${k}` : k;
  const pending = inFlight.get(flight);
  if (pending) return pending;

  const request = fetchResolve(key, options)
    .then((outcome) => {
      if (outcome) {
        cache.set(k, outcome);
        // A legacy id that resolves also warms its ref.
        if (outcome.state !== "NOT_FOUND" && "id" in key) cache.set(cacheKey({ ref: outcome.ref }), outcome);
      }
      return outcome;
    })
    .finally(() => inFlight.delete(flight));
  inFlight.set(flight, request);
  return request;
}
