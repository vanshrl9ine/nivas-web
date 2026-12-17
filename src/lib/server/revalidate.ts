import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";

import { cityPath, isSlug } from "@/lib/seo/urls";

/**
 * The post-deploy warm-up (DEC-111): `next build` prerenders `/` as a shell
 * without API reads (DEC-46 i), which would otherwise be served for up to
 * 300 s after every deploy. The deploy script calls
 * `POST /api/internal/revalidate` with `X-Nivas-Revalidate-Key` right after
 * `next start`; the route marks `/` and every city home stale, so the next
 * request renders them with data.
 *
 * Server only: the key is a runtime secret (`NIVAS_REVALIDATE_KEY`, never
 * `NEXT_PUBLIC_`), read here and nowhere else.
 */

export const REVALIDATE_KEY_HEADER = "X-Nivas-Revalidate-Key";
export const REVALIDATE_KEY_ENV = "NIVAS_REVALIDATE_KEY";
export const MIN_REVALIDATE_KEY_LENGTH = 32;

/** The configured key, or null when it is unset or too short to be one (then the route answers 404). */
export function configuredRevalidateKey(env: Record<string, string | undefined> = process.env): string | null {
  const key = env[REVALIDATE_KEY_ENV]?.trim() ?? "";
  return key.length >= MIN_REVALIDATE_KEY_LENGTH ? key : null;
}

/** Constant-time comparison: both sides are hashed first, so neither length nor content leaks through timing. */
export function revalidateKeyMatches(given: string | null, expected: string): boolean {
  if (!given) return false;
  const digest = (value: string) => createHash("sha256").update(value, "utf8").digest();
  return timingSafeEqual(digest(given), digest(expected));
}

/**
 * The paths to warm: `/` and one city home per city the API lists. When the
 * list cannot be read, every city home through the route pattern instead.
 */
export function warmUpPaths(citySlugs: readonly string[] | null): { path: string; type?: "page" }[] {
  if (citySlugs === null) return [{ path: "/" }, { path: "/city/[city]", type: "page" }];
  const cities = [...new Set(citySlugs.filter(isSlug))].sort();
  return [{ path: "/" }, ...cities.map((slug) => ({ path: cityPath(slug) }))];
}

/** Never cached, never indexed. */
export const REVALIDATE_RESPONSE_HEADERS: Readonly<Record<string, string>> = {
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex",
};

/** The same answer for an unset key, a wrong key and any other method, so the route cannot be probed. */
export function notFoundResponse(): Response {
  return new Response("Not Found", {
    status: 404,
    headers: { ...REVALIDATE_RESPONSE_HEADERS, "Content-Type": "text/plain; charset=utf-8" },
  });
}
