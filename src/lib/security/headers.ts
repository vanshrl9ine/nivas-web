/**
 * Security response headers for every route, read by next.config.ts
 * `headers()` (fe1 wires it in; the values are owned here).
 *
 * FE2-01 fills this in: HSTS, nosniff, Referrer-Policy, Permissions-Policy,
 * X-Frame-Options and the static CSP from tech-design §7.1, with the §3.20
 * deltas (media upload origin; Razorpay hosts only when NEXT_PUBLIC_PAID_PLANS
 * is on; the map tile host only when NEXT_PUBLIC_MAP_TILES_URL is set).
 *
 * next.config.ts imports this file directly, and on Node 22.18+ Next loads
 * that config with Node's own TypeScript type stripping. So this file stays
 * import-free and strip-only (no enums, namespaces or parameter properties),
 * and the config imports it with its extension:
 *   import { securityHeaders } from "./src/lib/security/headers.ts";
 */

/** A response header, in the shape next.config.ts `headers()` takes. */
export interface Header {
  key: string;
  value: string;
}

/** The variables the headers depend on; `process.env` fits. */
export type SecurityHeadersEnv = Readonly<Record<string, string | undefined>>;

/** Wave-0 stub: no headers yet, so nothing changes until FE2-01 lands. */
export function securityHeaders(env: SecurityHeadersEnv = process.env): Header[] {
  void env;
  return [];
}
