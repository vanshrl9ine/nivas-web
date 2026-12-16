import type { GoneInfo } from "@/lib/api/types-seo";

import type { PlaceKey, PlaceOutcome } from "./place-resolve";
import { goneInfoFrom, type ResolveKey, type ResolveOutcome } from "./resolve-cache";
import { listingPath, parseListingSegment } from "./urls";

/**
 * What the proxy does with one request (tech-design §2.4, §2.5), as a pure
 * function of the path and a resolver, so every rule is unit-tested:
 *
 * 1. A trailing slash anywhere, and upper case in `/city`, `/rent`, `/buy` and
 *    `/properties` paths, are fixed in the same 301 (query kept).
 * 2. `/properties/{segment}`: a legacy UUID, a bare ref (email links, DEC-16) or
 *    a slug that isn't the current one is resolved; LIVE → 301 to
 *    `/properties/{slug}-{ref}` (query kept), GONE → 410. A slugged URL whose
 *    answer is a real NOT_FOUND (the resolver's 404: hidden after reports, by
 *    a moderator, or with its seller deactivated) → 404 here, before the ISR
 *    page could serve its cached copy (DEC-102, W2-QA2-FE1-6). A wrong slug is
 *    redirected only on a fresh (uncached) answer, so a cached answer from
 *    before a slug-changing edit can never send a visitor back to the old
 *    slug (wave-1 review W1-FE1-2); the page itself never redirects a slugged
 *    URL, so the two caches can't bounce a request between them.
 * 3. `/city/{city}` and `/city/{city}/{locality}`: a city alias or a renamed
 *    locality is resolved and 308s to the hub's current path (query kept), in
 *    the same hop as any case or slash fix (W2-QA2-FE1-5: a redirect thrown by
 *    the ISR hub page itself goes out with two Location headers on a cache
 *    miss, so the page's own redirect is only the fallback).
 * 4. Everything else, and every resolver failure, goes on to the page, which
 *    decides between 200 and 404. The proxy never produces a 5xx.
 *
 * Only GET and HEAD are redirected; any other method passes through untouched.
 */

/** Path sections whose URLs are lower case by definition. */
export const LOWER_CASE_SECTIONS: ReadonlySet<string> = new Set(["properties", "city", "rent", "buy"]);

export type ProxyDecision =
  | { kind: "next" }
  | { kind: "redirect"; status: 301 | 308; pathname: string; search: string }
  | { kind: "gone"; info: GoneInfo }
  | { kind: "not-found" };

export interface ProxyInput {
  method: string;
  /** As received, percent-encoded (`request.nextUrl.pathname`). */
  pathname: string;
  /** Including the leading "?", or "". Kept on every redirect. */
  search: string;
}

/** `fresh`: skip the cache (the answer still refreshes it). */
export type Resolver = (key: ResolveKey, options?: { fresh?: boolean }) => Promise<ResolveOutcome | null>;

/** A hub's current path (FOUND), NOT_FOUND, or null when the lookup failed. */
export type PlaceResolver = (key: PlaceKey) => Promise<PlaceOutcome | null>;

/** Lower case where the section says so, no trailing slash, one leading slash. */
export function normalisePath(pathname: string): string {
  let path = pathname.replace(/^\/{2,}/, "/");
  if (path.length > 1) path = path.replace(/\/+$/, "");
  if (path === "") path = "/";
  const section = path.split("/")[1]?.toLowerCase() ?? "";
  return LOWER_CASE_SECTIONS.has(section) ? path.toLowerCase() : path;
}

/** Sections whose lists paginate with `?page=N`; page 1 is the clean URL. */
export const PAGED_SECTIONS: ReadonlySet<string> = new Set(["rent", "buy"]);

/**
 * The query without `page=1` (the first page's canonical URL has no `page`), or
 * the query unchanged. Other parameters and their order are kept.
 */
export function withoutFirstPage(search: string): string {
  const params = new URLSearchParams(search);
  const pages = params.getAll("page");
  if (pages.length !== 1 || pages[0] !== "1") return search;
  params.delete("page");
  const rest = params.toString();
  return rest ? `?${rest}` : "";
}

/** `/city/{city}` or `/city/{city}/{locality}`, not a file route such as the share image. */
function isHubPath(parts: string[]): boolean {
  if (parts[1] !== "city" || (parts.length !== 3 && parts.length !== 4)) return false;
  return parts.slice(2).every((part) => part !== "" && !/^(?:opengraph|twitter)-image/.test(part));
}

export async function decide(input: ProxyInput, resolve: Resolver, resolvePlace?: PlaceResolver): Promise<ProxyDecision> {
  const method = input.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD") return { kind: "next" };

  let target = normalisePath(input.pathname);

  const parts = target.split("/");
  if (parts.length === 3 && parts[1] === "properties" && parts[2]) {
    const segment = parseListingSegment(parts[2]);
    if (segment) {
      const key = segment.kind === "legacy-id" ? { id: segment.id } : { ref: segment.ref };
      let outcome = await resolve(key);
      if (segment.kind === "slugged" && outcome?.state === "LIVE" && listingPath(outcome) !== target) {
        // The slug looks stale: confirm before redirecting. A failed check lets the page answer.
        outcome = await resolve(key, { fresh: true });
      }
      if (outcome?.state === "GONE") return { kind: "gone", info: goneInfoFrom(outcome) };
      // A failed lookup (null) still goes to the page: fail open (DEC-102).
      if (outcome?.state === "NOT_FOUND" && segment.kind === "slugged") return { kind: "not-found" };
      if (outcome?.state === "LIVE") target = listingPath(outcome);
    }
  }

  let placeMoved = false;
  if (resolvePlace && isHubPath(parts)) {
    const key: PlaceKey = parts.length === 3 ? { citySlug: parts[2] } : { citySlug: parts[2], localityUrlSlug: parts[3] };
    const outcome = await resolvePlace(key);
    if (outcome?.state === "FOUND" && outcome.path !== target) {
      target = outcome.path;
      placeMoved = true;
    }
  }

  const search = parts.length === 3 && PAGED_SECTIONS.has(parts[1]) ? withoutFirstPage(input.search) : input.search;

  return target === input.pathname && search === input.search
    ? { kind: "next" }
    : { kind: "redirect", status: placeMoved ? 308 : 301, pathname: target, search };
}
