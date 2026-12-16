import type { GoneInfo } from "@/lib/api/types-seo";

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
 *    `/properties/{slug}-{ref}` (query kept), GONE → 410.
 * 3. Everything else, and every resolver failure, goes on to the page, which
 *    decides between 200 and 404. The proxy never produces a 5xx.
 *
 * Only GET and HEAD are redirected; any other method passes through untouched.
 */

/** Path sections whose URLs are lower case by definition. */
export const LOWER_CASE_SECTIONS: ReadonlySet<string> = new Set(["properties", "city", "rent", "buy"]);

export type ProxyDecision =
  | { kind: "next" }
  | { kind: "redirect"; status: 301; pathname: string; search: string }
  | { kind: "gone"; info: GoneInfo };

export interface ProxyInput {
  method: string;
  /** As received, percent-encoded (`request.nextUrl.pathname`). */
  pathname: string;
  /** Including the leading "?", or "". Kept on every redirect. */
  search: string;
}

export type Resolver = (key: ResolveKey) => Promise<ResolveOutcome | null>;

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

export async function decide(input: ProxyInput, resolve: Resolver): Promise<ProxyDecision> {
  const method = input.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD") return { kind: "next" };

  let target = normalisePath(input.pathname);

  const parts = target.split("/");
  if (parts.length === 3 && parts[1] === "properties" && parts[2]) {
    const segment = parseListingSegment(parts[2]);
    if (segment) {
      const outcome = await resolve(segment.kind === "legacy-id" ? { id: segment.id } : { ref: segment.ref });
      if (outcome?.state === "GONE") return { kind: "gone", info: goneInfoFrom(outcome) };
      if (outcome?.state === "LIVE") target = listingPath(outcome);
    }
  }

  const search = parts.length === 3 && PAGED_SECTIONS.has(parts[1]) ? withoutFirstPage(input.search) : input.search;

  return target === input.pathname && search === input.search
    ? { kind: "next" }
    : { kind: "redirect", status: 301, pathname: target, search };
}
