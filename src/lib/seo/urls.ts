import type { SearchCriteria } from "@/lib/api/types";
import { criteriaToSearchParams } from "@/lib/search-params";

import { formatFacet, sectionFor, type LandingCriteria } from "./facets";

/**
 * The one place that composes public URLs (tech-design §0.4: the backend owns
 * data, the web owns URLs). Pure functions, safe on the server and in the browser.
 *
 * Every link to a listing, city, locality or landing goes through here, so a
 * change to the URL grammar is one change.
 */

/** DEC-03: canonical host from NEXT_PUBLIC_SITE_URL; https://nivas.example until the domain exists. */
export const DEFAULT_SITE_URL = "https://nivas.example";

export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || DEFAULT_SITE_URL).replace(/\/+$/, "");
}

/** An absolute URL on the canonical host for a site path ("/city/pune"). */
export function absoluteUrl(path: string): string {
  return `${siteUrl()}${path.startsWith("/") ? path : `/${path}`}`;
}

/**
 * A page's canonical URL exactly as the page's `<link rel="canonical">` shows
 * it: Next writes the site root as the bare origin ("https://www.nivas.in"),
 * so sitemaps do the same and the two strings always match.
 */
export function canonicalUrl(path: string): string {
  return path === "/" ? siteUrl() : absoluteUrl(path);
}

// -- listing refs ---------------------------------------------------------------

/** 8 characters of lower-case Crockford base32 (no i, l, o, u). */
export const REF_PATTERN = /^[0-9abcdefghjkmnpqrstvwxyz]{8}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isRef(value: string): boolean {
  return REF_PATTERN.test(value);
}

/** What a `/properties/{segment}` path segment names. */
export type ListingSegment =
  | { kind: "slugged"; slug: string; ref: string }
  | { kind: "bare-ref"; ref: string }
  | { kind: "legacy-id"; id: string };

/**
 * Parses `/properties/{segment}`: `{slug}-{ref}`, a bare ref (email links,
 * DEC-16) or a legacy UUID. Null means the segment can only be a 404.
 */
export function parseListingSegment(segment: string): ListingSegment | null {
  if (UUID_PATTERN.test(segment)) return { kind: "legacy-id", id: segment.toLowerCase() };
  if (isRef(segment)) return { kind: "bare-ref", ref: segment };
  const cut = segment.lastIndexOf("-");
  if (cut <= 0) return null;
  const ref = segment.slice(cut + 1);
  const slug = segment.slice(0, cut);
  return isRef(ref) ? { kind: "slugged", slug, ref } : null;
}

/**
 * Where a listing page sends a segment it has loaded, or null to render it
 * (wave-1 review W1-FE1-2). A bare ref goes to the full URL. A slugged URL is
 * rendered whatever its slug, with the canonical from the listing: the proxy
 * alone redirects a wrong slug, on a fresh answer, so a page whose cached
 * listing is older or newer than the proxy's can't send the request back.
 */
export function listingPageRedirect(segment: ListingSegment, listing: ListingPathInput): string | null {
  return segment.kind === "bare-ref" ? listingPath(listing) : null;
}

// -- paths ----------------------------------------------------------------------

/** The fields a listing path needs; any card summary, SEO detail or sitemap item fits. */
export interface ListingPathInput {
  id?: string | null;
  ref?: string | null;
  slug?: string | null;
}

/**
 * `/properties/{slug}-{ref}`. A summary indexed before the slug backfill has no
 * ref yet: it gets `/properties/{id}`, which the proxy 301s to the canonical URL.
 */
export function listingPath(listing: ListingPathInput): string {
  if (listing.ref && isRef(listing.ref)) {
    return isSlug(listing.slug)
      ? `/properties/${listing.slug}-${listing.ref}`
      : `/properties/${listing.ref}`;
  }
  if (listing.id && UUID_PATTERN.test(listing.id)) return `/properties/${listing.id.toLowerCase()}`;
  throw new Error("listingPath needs a valid ref or id");
}

/** Slugs are lower-case words joined by single hyphens (§3.0.1). */
export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export function isSlug(value: string | null | undefined): value is string {
  return typeof value === "string" && SLUG_PATTERN.test(value);
}

function slugOrThrow(value: string, what: string): string {
  const slug = value.toLowerCase();
  if (!isSlug(slug)) {
    // A city *name* ("New Delhi") is not a slug: link through searchPathFor instead.
    throw new Error(`${what} must be a slug, got ${JSON.stringify(value)}`);
  }
  return slug;
}

/** `/city/{slug}`. Throws on anything that isn't a slug (use `searchPathFor` for names). */
export function cityPath(citySlug: string): string {
  return `/city/${slugOrThrow(citySlug, "citySlug")}`;
}

/** `/city/{city}/{locality}`. Throws on anything that isn't a slug. */
export function localityPath(citySlug: string, localityUrlSlug: string): string {
  return `${cityPath(citySlug)}/${slugOrThrow(localityUrlSlug, "localityUrlSlug")}`;
}

/**
 * The clean landing for these criteria (`/rent/2-bhk-flats-in-bengaluru`), or
 * null when the grammar can't express them; use `searchPathFor` then.
 */
export function landingPath(criteria: LandingCriteria): string | null {
  const facet = formatFacet(criteria);
  return facet === null ? null : `/${sectionFor(criteria.listingType)}/${facet}`;
}

/**
 * The `/search` query for criteria. `sellerType` is set here when the shared
 * serialiser leaves it out (fe2 added it there after wave 1; until that merges
 * a by-owner landing would otherwise list agents too). A no-op once it does.
 */
export function searchQuery(criteria: SearchCriteria): URLSearchParams {
  const params = criteriaToSearchParams(criteria);
  if (criteria.sellerType && !params.has("sellerType")) params.set("sellerType", criteria.sellerType);
  return params;
}

/** `/search?…` for criteria (noindex, disallowed): for filters a landing can't express. */
export function searchPathFor(criteria: SearchCriteria): string {
  const query = searchQuery(criteria).toString();
  return query ? `/search?${query}` : "/search";
}

/**
 * The canonical path for a public page: lower case, no trailing slash, and no
 * query except `page` when it is 2 or more. Built from route params only, so
 * `utm_*`, `gclid`, `sort` and filters never reach a canonical.
 */
export function canonicalPath(path: string, page?: number | null): string {
  let clean = path.split(/[?#]/)[0].toLowerCase();
  if (clean.length > 1) clean = clean.replace(/\/+$/, "");
  if (clean === "") clean = "/";
  return page != null && Number.isInteger(page) && page >= 2 ? `${clean}?page=${page}` : clean;
}

/**
 * Canonical paths of organic result cards, for `itemList()`; a card without a
 * usable ref or id is skipped rather than breaking the page.
 */
export function organicListingPaths(cards: readonly ListingPathInput[]): string[] {
  return cards.flatMap((card) => {
    try {
      return [listingPath(card)];
    } catch {
      return [];
    }
  });
}
