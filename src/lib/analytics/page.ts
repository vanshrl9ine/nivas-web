/**
 * What a page view tells GA about the page, and nothing more (review B-1, S-1).
 *
 * - `safePagePath`: the path plus an allow-list of query keys (campaign tags
 *   and `page`). Everything else is dropped: unsubscribe, reset and
 *   verification tokens, the free text of `/search?q=`, `/login?next=`.
 *   Path segments that are tokens (`/r/{token}`) are replaced.
 * - `pageContext`: `page_type` and `landing_template` from the path alone, so
 *   the root tracker can type every page view, server pages included,
 *   without each page having to say what it is.
 */

import type { PageType } from "./events";

/** The only query keys that reach GA. */
export const ALLOWED_QUERY_KEYS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "gclid",
  "page",
] as const;

/** Route roots whose next segment is a secret, never sent. */
const TOKEN_SEGMENT_ROOTS = new Set(["r"]);

/**
 * `pathWithQuery` (or a full URL) reduced to what GA may see: the path, with
 * token segments replaced, and only the allow-listed query keys.
 */
export function safePagePath(pathWithQuery: string): string {
  let input = pathWithQuery.trim();
  // A full URL: keep only its path and query.
  const absolute = /^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i.exec(input);
  if (absolute) input = input.slice(absolute[0].length) || "/";

  const hashless = input.split("#")[0];
  const queryAt = hashless.indexOf("?");
  const rawPath = queryAt === -1 ? hashless : hashless.slice(0, queryAt);
  const rawQuery = queryAt === -1 ? "" : hashless.slice(queryAt + 1);

  const segments = rawPath.split("/");
  const path = segments
    .map((segment, index) =>
      index === 2 && TOKEN_SEGMENT_ROOTS.has(segments[1]?.toLowerCase() ?? "") && segment
        ? ":token"
        : segment,
    )
    .join("/");

  const query = new URLSearchParams(rawQuery);
  const kept = new URLSearchParams();
  for (const key of ALLOWED_QUERY_KEYS) {
    const value = query.get(key);
    if (value !== null && value !== "") kept.set(key, value);
  }
  const keptQuery = kept.toString();
  return `${path || "/"}${keptQuery ? `?${keptQuery}` : ""}`;
}

/**
 * A referrer as GA may see it: on our own origin the safe path, elsewhere the
 * origin only (another site's URL may carry anything).
 */
export function safeReferrer(referrer: string, origin: string): string {
  if (!referrer) return "";
  const match = /^([a-z][a-z0-9+.-]*:\/\/[^/?#]*)/i.exec(referrer);
  if (!match) return "";
  const referrerOrigin = match[1].toLowerCase();
  if (referrerOrigin === origin.toLowerCase()) return origin + safePagePath(referrer);
  return `${referrerOrigin}/`;
}

const ACCOUNT_ROOTS = new Set([
  "account",
  "shortlist",
  "saved-searches",
  "notifications",
  "alerts",
]);
const AUTH_ROOTS = new Set(["login", "register", "forgot-password", "reset-password"]);
const LEGAL_ROOTS = new Set([
  "privacy",
  "terms",
  "listing-policy",
  "refunds",
  "cookies",
  "grievance",
  "contact",
  "about",
]);

export interface PageContext {
  page_type: PageType;
  landing_template?: string;
}

/**
 * The landing template of a facet, e.g. `/rent/2-bhk-flats-in-koramangala-bengaluru`
 * → `rent_bhk_flats`, `/buy/villas-in-pune-by-owner` → `buy_villas_by_owner`.
 * The place is left out: the path cannot tell a locality from a city without
 * the registry, and the template is about the shape of the page.
 */
export function landingTemplate(section: string, facet: string): string | undefined {
  const match = /^(?:(\d)-bhk-)?([a-z-]+?)-in-.+?(-by-owner)?$/.exec(facet.toLowerCase());
  if (!match) return undefined;
  const [, bhk, group, byOwner] = match;
  return [section, bhk ? "bhk" : null, group.replace(/-/g, "_"), byOwner ? "by_owner" : null]
    .filter(Boolean)
    .join("_");
}

/** The template a path is rendered from (§3.21 `page_type`). */
export function pageContext(pathname: string): PageContext {
  const segments = safePagePath(pathname).split("?")[0].split("/").filter(Boolean);
  const root = (segments[0] ?? "").toLowerCase();

  if (segments.length === 0) return { page_type: "home" };
  if (root === "city") return { page_type: segments.length > 2 ? "locality" : "city" };
  if ((root === "rent" || root === "buy") && segments[1]) {
    const template = landingTemplate(root, segments[1]);
    return template
      ? { page_type: "landing", landing_template: template }
      : { page_type: "landing" };
  }
  if (root === "properties") return { page_type: "listing" };
  if (root === "search") return { page_type: "search" };
  if (root === "post-property") return { page_type: "post_property" };
  if (root === "safety") return { page_type: "safety" };
  if (root === "enquiries") return { page_type: "my_enquiries" };
  if (root === "dashboard" || root === "admin") return { page_type: "dashboard" };
  if (ACCOUNT_ROOTS.has(root)) return { page_type: "account" };
  if (AUTH_ROOTS.has(root)) return { page_type: "auth" };
  if (LEGAL_ROOTS.has(root)) return { page_type: "legal" };
  return { page_type: "other" };
}
