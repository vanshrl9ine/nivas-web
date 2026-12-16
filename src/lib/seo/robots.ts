import type { MetadataRoute } from "next";

import { isProductionEnv } from "./site-env";
import { absoluteUrl } from "./urls";

/**
 * Paths crawlers must not fetch in production (backlog §3.9): private and
 * personal pages, the unbounded `/search` parameter space (clean landings
 * serve that demand), click redirects, compare, and the API.
 */
export const DISALLOWED_PATHS = [
  "/search",
  "/dashboard",
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/shortlist",
  "/saved-searches",
  "/notifications",
  "/enquiries",
  "/account",
  "/admin",
  "/alerts/",
  "/r/",
  "/compare",
  "/api/",
] as const;

/**
 * robots.txt for an environment: production allows the site minus
 * `DISALLOWED_PATHS` and names the sitemap index; anything else
 * (local, CI, staging, preview) disallows everything.
 */
export function robotsFor(env: Readonly<Record<string, string | undefined>>): MetadataRoute.Robots {
  if (!isProductionEnv(env)) {
    return { rules: { userAgent: "*", disallow: "/" } };
  }
  return {
    rules: { userAgent: "*", allow: "/", disallow: [...DISALLOWED_PATHS] },
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
