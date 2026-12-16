import "server-only";

import type { PromotionClickResult } from "@/lib/api/types-seo";
import { cityPath, isRef, isSlug } from "@/lib/seo/urls";

import { apiBaseUrl, edgeHeaders } from "./upstream";

/**
 * `/r/{token}` (F-07): a sponsored-alert email link. The click is recorded by
 * analytics (one per token per 10 minutes, bots and HEAD dropped there), and
 * the visitor goes to the listing. The target is composed here from a
 * validated ref and slug, never taken from the token or any input, so the
 * route can't become an open redirect.
 */

/** Signed tokens are base64url segments joined by dots (DEC-21). */
const TOKEN_PATTERN = /^[A-Za-z0-9_.-]{1,1024}$/;
const CLICK_TIMEOUT_MS = 1500;

export const ALERT_UTM = "utm_source=saved_search_alert&utm_medium=email&utm_campaign=alert_sponsor";

export const REDIRECT_HEADERS: Readonly<Record<string, string>> = {
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex",
  "Cache-Control": "no-store",
};

export interface ClickInput {
  token: string;
  method: string;
  userAgent: string | null;
  secFetchUser: string | null;
  requestId?: string;
}

/** The site path to send the visitor to for an analytics answer. */
export function targetFor(result: unknown): string {
  if (!result || typeof result !== "object") return "/";
  const answer = result as Partial<PromotionClickResult> & Record<string, unknown>;
  if (answer.state === "LIVE" && typeof answer.ref === "string" && typeof answer.slug === "string") {
    if (isRef(answer.ref) && isSlug(answer.slug)) return `/properties/${answer.slug}-${answer.ref}?${ALERT_UTM}`;
  }
  if ((answer.state === "GONE" || answer.state === "LIVE") && typeof answer.citySlug === "string" && isSlug(answer.citySlug)) {
    return cityPath(answer.citySlug);
  }
  return "/";
}

/** Records the click and answers where to go; "/" for a bad token or any failure. */
export async function resolveClick(input: ClickInput, warn: (line: string) => void = console.warn): Promise<string> {
  if (!TOKEN_PATTERN.test(input.token)) return "/";
  try {
    const response = await fetch(`${apiBaseUrl()}/api/v1/analytics/promotion-clicks`, {
      method: "POST",
      headers: { ...edgeHeaders(input.requestId), "Content-Type": "application/json" },
      body: JSON.stringify({
        token: input.token,
        userAgent: input.userAgent ?? "",
        secFetchUser: input.secFetchUser,
        method: input.method.toUpperCase(),
      }),
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(CLICK_TIMEOUT_MS),
    });
    if (!response.ok) {
      if (response.status !== 400) warn(`promotion click failed: status ${response.status} request ${input.requestId ?? "-"}`);
      return "/";
    }
    return targetFor(await response.json());
  } catch (error) {
    warn(`promotion click failed: ${error instanceof Error ? error.name : "error"} request ${input.requestId ?? "-"}`);
    return "/";
  }
}

/** The 302 itself: a relative Location on this site, plus the privacy headers. */
export function redirectResponse(path: string): Response {
  const location = path.startsWith("/") && !path.startsWith("//") ? path : "/";
  return new Response(null, { status: 302, headers: { ...REDIRECT_HEADERS, Location: location } });
}
