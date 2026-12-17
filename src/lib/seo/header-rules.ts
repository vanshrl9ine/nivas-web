import { securityHeaders } from "../security/headers";

import { isProductionEnv, NON_PRODUCTION_ROBOTS_HEADER } from "./site-env";

/**
 * The `headers()` rules of next.config.ts. Config headers replace a route's
 * own headers with the same key, and when two rules set one key the later
 * wins, so order matters:
 *
 * 1. fe2's security headers on every path;
 * 2. outside production, `X-Robots-Tag: noindex, nofollow` on every path
 *    (tech-design §3.1; follows NIVAS_ENV at build time);
 * 3. `/r/{token}` keeps `Referrer-Policy: no-referrer`: the email or in-app URL
 *    carries a token that must not reach the listing page or a third party
 *    (§3.9, FE1-12; qa2 W2-QA2-FE1-1). Without this rule the security set's
 *    `strict-origin-when-cross-origin` replaced the route's own policy.
 *
 * Relative imports: next.config.ts is compiled without the "@/" alias.
 */
export interface HeaderRule {
  source: string;
  headers: { key: string; value: string }[];
}

export const CLICK_REDIRECT_SOURCE = "/r/:path*";

export function headerRules(env: NodeJS.ProcessEnv): HeaderRule[] {
  const rules: HeaderRule[] = [];
  const security = securityHeaders(env);
  if (security.length > 0) rules.push({ source: "/:path*", headers: security });
  if (!isProductionEnv(env)) {
    rules.push({ source: "/:path*", headers: [{ ...NON_PRODUCTION_ROBOTS_HEADER }] });
  }
  rules.push({ source: CLICK_REDIRECT_SOURCE, headers: [{ key: "Referrer-Policy", value: "no-referrer" }] });
  return rules;
}
