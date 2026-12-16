import { apiBaseUrl, edgeHeaders, SLUG_PATTERN as SLUG } from "@/lib/server/upstream";

import { RESOLVE_TIMEOUT_MS, ResolveCache } from "./resolve-cache";
import { cityPath, localityPath } from "./urls";

/**
 * The proxy's place resolver (W2-QA2-FE1-5): `GET /places/resolve` for a city
 * or locality hub path, with the edge key and a 500 ms budget, behind an
 * in-process LRU (5 minutes; places move rarely). It answers with the hub's
 * current path, so a city alias ("/city/bombay") or a renamed locality is
 * redirected once, in the proxy, before the ISR page renders. A redirect
 * thrown while Next 16 prerenders an ISR page on a cache miss goes out with
 * its Location header twice (the render sets it on the response, then the
 * cache entry's headers are appended), so the hub pages keep their
 * `permanentRedirect` only as a fallback for when this lookup fails.
 *
 * Failures are never cached and never thrown: the caller lets the page decide.
 */

export type PlaceOutcome = { state: "FOUND"; path: string } | { state: "NOT_FOUND" };

export interface PlaceKey {
  citySlug: string;
  localityUrlSlug?: string;
}

export const PLACE_TTL_MS = 300_000;

export interface PlaceResolveOptions {
  requestId?: string;
  cache?: ResolveCache<PlaceOutcome>;
  timeoutMs?: number;
  warn?: (message: string) => void;
}

const sharedCache = new ResolveCache<PlaceOutcome>({ ttl: () => PLACE_TTL_MS, maxEntries: 2_000 });
const inFlight = new Map<string, Promise<PlaceOutcome | null>>();

const slug = (value: unknown): value is string => typeof value === "string" && SLUG.test(value);

/** The hub's current path from a resolve body, or null when the body is not one we can trust in a Location header. */
export function hubPathFrom(body: unknown, key: PlaceKey): string | null {
  if (!body || typeof body !== "object") return null;
  const value = body as { state?: unknown; city?: { slug?: unknown } | null; locality?: { urlSlug?: unknown } | null };
  if (value.state !== "OK" && value.state !== "MOVED") return null;
  const city = value.city?.slug;
  if (!slug(city)) return null;
  if (key.localityUrlSlug === undefined) return cityPath(city);
  // A MOVED city without a locality answer keeps the asked locality (as the page does).
  const locality = value.locality?.urlSlug ?? (value.state === "MOVED" ? key.localityUrlSlug : undefined);
  return slug(locality) ? localityPath(city, locality) : null;
}

async function fetchPlace(key: PlaceKey, options: PlaceResolveOptions): Promise<PlaceOutcome | null> {
  const warn = options.warn ?? ((message: string) => console.warn(message));
  const query = new URLSearchParams({ city: key.citySlug });
  if (key.localityUrlSlug !== undefined) query.set("locality", key.localityUrlSlug);
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl()}/api/v1/places/resolve?${query}`, {
      headers: edgeHeaders(options.requestId),
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(options.timeoutMs ?? RESOLVE_TIMEOUT_MS),
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    const reason = name === "TimeoutError" ? "timeout" : name === "ServerConfigError" ? "server not configured" : "unreachable";
    warn(`[proxy] request=${options.requestId ?? "-"} place resolve failed: ${reason}`);
    return null;
  }
  if (response.status === 404 || response.status === 400) return { state: "NOT_FOUND" };
  if (!response.ok || response.type === "opaqueredirect") {
    warn(`[proxy] request=${options.requestId ?? "-"} place resolve failed: status ${response.status}`);
    return null;
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  const path = hubPathFrom(body, key);
  if (!path) {
    // A city without the asked locality is the page's 404; anything else is unexpected.
    if ((body as { state?: unknown } | null)?.state === "OK" && key.localityUrlSlug !== undefined) return { state: "NOT_FOUND" };
    warn(`[proxy] request=${options.requestId ?? "-"} place resolve failed: unexpected body`);
    return null;
  }
  return { state: "FOUND", path };
}

/**
 * The current path of a city or locality hub, NOT_FOUND, or null when the
 * lookup failed. Concurrent lookups of one place share a request.
 */
export async function resolvePlace(key: PlaceKey, options: PlaceResolveOptions = {}): Promise<PlaceOutcome | null> {
  if (!slug(key.citySlug) || (key.localityUrlSlug !== undefined && !slug(key.localityUrlSlug))) {
    return { state: "NOT_FOUND" };
  }
  const cache = options.cache ?? sharedCache;
  const k = key.localityUrlSlug === undefined ? key.citySlug : `${key.citySlug}/${key.localityUrlSlug}`;
  const hit = cache.get(k);
  if (hit) return hit;
  const pending = inFlight.get(k);
  if (pending) return pending;
  const request = fetchPlace(key, options)
    .then((outcome) => {
      if (outcome) cache.set(k, outcome);
      return outcome;
    })
    .finally(() => inFlight.delete(k));
  inFlight.set(k, request);
  return request;
}
