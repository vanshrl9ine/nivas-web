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
 * The landings use it too (PM-ADMIN-SEO-03): a city alias in a landing URL
 * ("/rent/2-bhk-flats-in-bangalore") is redirected in the same hop as a case,
 * slash or `?page=1` fix. And an unknown place is answered with the site's
 * 404 page by the proxy (PM-SEEKER-05), because a `notFound()` thrown by an
 * ISR page goes out as an empty document that only shows the 404 page once
 * JavaScript runs.
 *
 * Failures are never cached and never thrown: the caller lets the page decide.
 */

/**
 * FOUND: the asked place exists, with its current slugs (a city alias or a
 * renamed locality already followed). `localityUrlSlug` is null exactly when
 * no locality was asked.
 */
export type PlaceOutcome =
  | { state: "FOUND"; citySlug: string; localityUrlSlug: string | null }
  | { state: "NOT_FOUND" };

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

/**
 * The place from a resolve body, NOT_FOUND for a city without the asked
 * locality, or null when the body is not one we can trust in a Location header.
 */
export function placeFrom(body: unknown, key: PlaceKey): PlaceOutcome | null {
  if (!body || typeof body !== "object") return null;
  const value = body as { state?: unknown; city?: { slug?: unknown } | null; locality?: { urlSlug?: unknown } | null };
  if (value.state !== "OK" && value.state !== "MOVED") return null;
  const city = value.city?.slug;
  if (!slug(city)) return null;
  if (key.localityUrlSlug === undefined) return { state: "FOUND", citySlug: city, localityUrlSlug: null };
  // A MOVED city without a locality answer keeps the asked locality (as the pages do).
  const locality = value.locality?.urlSlug ?? (value.state === "MOVED" ? key.localityUrlSlug : null);
  if (locality === null) return { state: "NOT_FOUND" };
  return slug(locality) ? { state: "FOUND", citySlug: city, localityUrlSlug: locality } : null;
}

/** The hub's current path for a FOUND place: `/city/{city}` or `/city/{city}/{locality}`. */
export function hubPathOf(place: { citySlug: string; localityUrlSlug: string | null }): string {
  return place.localityUrlSlug === null ? cityPath(place.citySlug) : localityPath(place.citySlug, place.localityUrlSlug);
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
  const place = placeFrom(body, key);
  if (!place) warn(`[proxy] request=${options.requestId ?? "-"} place resolve failed: unexpected body`);
  return place;
}

/**
 * The current slugs of a city or locality, NOT_FOUND, or null when the lookup
 * failed. Concurrent lookups of one place share a request.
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

// -- the active cities, for reading a landing's place token ---------------------

export type CitiesOutcome = { state: "FOUND"; slugs: readonly string[] };

const citiesCache = new ResolveCache<CitiesOutcome>({ ttl: () => PLACE_TTL_MS, maxEntries: 1 });
let citiesInFlight: Promise<CitiesOutcome | null> | null = null;

/** The slugs from a `GET /places/cities` body, or null when it isn't a list of cities. */
export function citySlugsFrom(body: unknown): string[] | null {
  if (!Array.isArray(body) || body.length === 0) return null;
  const slugs = body.map((city: { slug?: unknown } | null) => city?.slug);
  return slugs.every(slug) ? (slugs as string[]) : null;
}

type LookupOptions = Omit<PlaceResolveOptions, "cache">;

async function fetchCities(options: LookupOptions): Promise<CitiesOutcome | null> {
  const warn = options.warn ?? ((message: string) => console.warn(message));
  try {
    const response = await fetch(`${apiBaseUrl()}/api/v1/places/cities`, {
      headers: edgeHeaders(options.requestId),
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(options.timeoutMs ?? RESOLVE_TIMEOUT_MS),
    });
    const slugs = response.ok && response.type !== "opaqueredirect" ? citySlugsFrom(await response.json()) : null;
    if (slugs) return { state: "FOUND", slugs };
    warn(`[proxy] request=${options.requestId ?? "-"} cities failed: status ${response.status}`);
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    warn(`[proxy] request=${options.requestId ?? "-"} cities failed: ${name === "TimeoutError" ? "timeout" : "unreachable"}`);
  }
  return null;
}

/**
 * The active city slugs (`GET /places/cities`), cached for five minutes like
 * the places, or null when the lookup failed (never cached).
 */
export async function resolveCitySlugs(
  options: LookupOptions & { cache?: ResolveCache<CitiesOutcome> } = {},
): Promise<readonly string[] | null> {
  const cache = options.cache ?? citiesCache;
  const hit = cache.get("cities");
  if (hit) return hit.slugs;
  // Concurrent lookups share a request (with the shared cache only, so tests stay independent).
  const shared = options.cache === undefined;
  const request =
    (shared ? citiesInFlight : null) ??
    fetchCities(options).then((outcome) => {
      if (outcome) cache.set("cities", outcome);
      return outcome;
    });
  if (shared && !citiesInFlight) {
    citiesInFlight = request;
    void request.finally(() => {
      citiesInFlight = null;
    });
  }
  return (await request)?.slugs ?? null;
}
