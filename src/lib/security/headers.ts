/**
 * Security response headers for every route, read by next.config.ts
 * `headers()` (fe1 wires it in; the values are owned here).
 *
 * The set is tech-design §7.1: HSTS, nosniff, Referrer-Policy,
 * Permissions-Policy, X-Frame-Options and a static, nonce-free CSP (so ISR
 * keeps working), plus the backlog §3.20 deltas:
 * - the browser's API origin and the media upload origin in `connect-src`;
 * - the payment checkout only when NEXT_PUBLIC_PAID_PLANS is on: the origin of
 *   NEXT_PUBLIC_RAZORPAY_CHECKOUT_URL in `script-src` (so e2e can point it at
 *   the mock's stand-in) and the gateway's hosts in `frame-src`/`connect-src`;
 * - the map tile host only when NEXT_PUBLIC_MAP_TILES_URL is set.
 *
 * Values from the environment are accepted only as plain http(s) origins; any
 * other value is ignored, so a stray character can never break or widen the
 * policy.
 *
 * next.config.ts imports this file directly by a relative path, outside
 * Next's bundler, so it stays free of path aliases and of any import at all,
 * and uses only TypeScript that type stripping can remove (no enums,
 * namespaces or parameter properties). The headers are computed when Next
 * builds, like every NEXT_PUBLIC_ value.
 */

/** A response header, in the shape next.config.ts `headers()` takes. */
export interface Header {
  key: string;
  value: string;
}

/** The variables the headers depend on; `process.env` fits. */
export type SecurityHeadersEnv = Readonly<Record<string, string | undefined>>;

/** Where the checkout script comes from when the variable is unset (§3.20). */
export const DEFAULT_CHECKOUT_URL = "https://checkout.razorpay.com/v1/checkout.js";
const DEFAULT_API_BASE_URL = "http://localhost:8080";

/** The payment gateway's own hosts: its checkout frame and API (TD §A5.3). */
const GATEWAY_FRAME_ORIGINS = ["https://api.razorpay.com", "https://checkout.razorpay.com"];
const GATEWAY_CONNECT_ORIGINS = ["https://api.razorpay.com"];

/** Google Analytics 4 with gtag.js, as Google documents for a CSP. */
const GA_SCRIPT_ORIGINS = ["https://*.googletagmanager.com"];
const GA_CONNECT_ORIGINS = [
  "https://*.google-analytics.com",
  "https://*.analytics.google.com",
  "https://*.googletagmanager.com",
];

/** True for the values a feature flag is switched on with: true, 1, on, yes. */
export function isFlagOn(value: string | undefined): boolean {
  return /^(true|1|on|yes)$/i.test((value ?? "").trim());
}

const HOST_PORT =
  /^(\*\.)?[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*(:\d{1,5})?$/;

/**
 * The origin (`scheme://host[:port]`) of an http(s) URL, or null for anything
 * else. Built from a strict pattern rather than `new URL()` so nothing outside
 * `[a-z0-9.-:]` (and a leading `*.` for tile templates) reaches the header.
 */
export function originOf(url: string | undefined, allowWildcard = false): string | null {
  const trimmed = (url ?? "").trim();
  if (/\s/.test(trimmed)) return null;
  const match = /^(https?):\/\/([^/?#]+)/i.exec(trimmed);
  if (!match) return null;
  const scheme = match[1].toLowerCase();
  let hostPort = match[2].toLowerCase();
  if (allowWildcard) {
    // Tile templates spread load over subdomains: https://{s}.tile.example/...
    hostPort = hostPort.replace(/^\{[a-z0-9]+\}\./, "*.");
  }
  if (!HOST_PORT.test(hostPort)) return null; // also refuses user:pass@host
  if (!allowWildcard && hostPort.startsWith("*.")) return null;
  return `${scheme}://${hostPort}`;
}

function unique(values: (string | null | undefined)[]): string[] {
  return [...new Set(values.filter((value): value is string => Boolean(value)))];
}

/** The Content-Security-Policy value for this build's environment. */
export function contentSecurityPolicy(env: SecurityHeadersEnv = process.env): string {
  const development = env.NODE_ENV === "development";
  const paidPlans = isFlagOn(env.NEXT_PUBLIC_PAID_PLANS);

  const apiOrigin = originOf(env.NEXT_PUBLIC_API_BASE_URL || DEFAULT_API_BASE_URL);
  const uploadOrigin = originOf(env.NEXT_PUBLIC_MEDIA_UPLOAD_ORIGIN);
  const tileOrigin = originOf(env.NEXT_PUBLIC_MAP_TILES_URL, true);
  const checkoutOrigin = paidPlans
    ? originOf(env.NEXT_PUBLIC_RAZORPAY_CHECKOUT_URL || DEFAULT_CHECKOUT_URL)
    : null;

  const script = unique([
    "'self'",
    "'unsafe-inline'",
    development ? "'unsafe-eval'" : null,
    ...GA_SCRIPT_ORIGINS,
    checkoutOrigin,
  ]);
  const connect = unique([
    "'self'",
    apiOrigin,
    uploadOrigin,
    ...GA_CONNECT_ORIGINS,
    ...(paidPlans ? GATEWAY_CONNECT_ORIGINS : []),
    tileOrigin,
  ]);
  // `https:` covers listing images until they all come from our media host (D5);
  // the API and upload origins are listed for local stacks that serve images
  // over plain http (the mock API, MinIO). Over https they add nothing.
  const img = unique(["'self'", "data:", "blob:", "https:", apiOrigin, uploadOrigin, tileOrigin]);
  const frame = unique(["'self'", ...(paidPlans ? GATEWAY_FRAME_ORIGINS : []), checkoutOrigin]);

  // A stack whose API is plain http (local, CI, the mock) must not have its
  // requests upgraded to https; every deployed stack talks to an https API.
  const upgrade = apiOrigin !== null && apiOrigin.startsWith("https://");

  const directives = [
    "default-src 'self'",
    `script-src ${script.join(" ")}`,
    `connect-src ${connect.join(" ")}`,
    `img-src ${img.join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    `frame-src ${frame.join(" ")}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    upgrade ? "upgrade-insecure-requests" : null,
  ];
  return directives.filter(Boolean).join("; ");
}

/** Every security header, for `headers()` on `/:path*`. */
export function securityHeaders(env: SecurityHeadersEnv = process.env): Header[] {
  const paidPlans = isFlagOn(env.NEXT_PUBLIC_PAID_PLANS);
  // The gateway's frame may use the Payment Request API (UPI apps); nothing else may.
  const payment = paidPlans ? `payment=(self "${GATEWAY_FRAME_ORIGINS.join('" "')}")` : "payment=()";
  return [
    // No `preload` until the apex and every subdomain are on HTTPS (TD §7.1).
    { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    // "Near me" needs geolocation on our own pages.
    {
      key: "Permissions-Policy",
      value: `geolocation=(self), camera=(), microphone=(), ${payment}, usb=()`,
    },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Content-Security-Policy", value: contentSecurityPolicy(env) },
  ];
}
