import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";

// Relative imports: next.config.ts is compiled on its own, without the "@/" alias.
import { securityHeaders } from "./src/lib/security/headers";
import { remotePatternsFor } from "./src/lib/seo/images";
import { assertSiteUrlForBuild, isProductionEnv, NON_PRODUCTION_ROBOTS_HEADER } from "./src/lib/seo/site-env";

/**
 * Next config. fe1 owns this file; the security header set comes from fe2's
 * `securityHeaders()` (backlog §1.4) and is applied to every response.
 *
 * Build-time environment: NEXT_PUBLIC_SITE_URL (required) and NIVAS_ENV
 * (`production` turns off the noindex header and opens robots.txt).
 */
const nextConfig: NextConfig = {
  // No "X-Powered-By: Next.js" (tech-design §7.1).
  poweredByHeader: false,

  // The proxy (src/proxy.ts) removes trailing slashes itself, together with
  // upper case, so `/City/Mumbai/` is one 301 instead of Next's 308 and then a
  // second redirect (tech-design §2.4).
  skipTrailingSlashRedirect: true,

  // next/image optimises only hosts in NIVAS_IMAGE_HOSTS (the media host
  // included); pages render any other host `unoptimized` (tech-design §7.6).
  // Inlined into both bundles so server and browser agree on which images
  // next/image may optimise (src/lib/seo/images.ts). Host names, not secrets.
  // `remotePatterns` below is read again by `next start`: set the variable to
  // the same value at build and at run time.
  env: { NIVAS_IMAGE_HOSTS: process.env.NIVAS_IMAGE_HOSTS ?? "" },
  images: {
    remotePatterns: remotePatternsFor(process.env),
    formats: ["image/avif", "image/webp"],
    qualities: [60, 75],
    minimumCacheTTL: 86400,
    // Local and CI image hosts (the mock API) are on loopback; production never is.
    dangerouslyAllowLocalIP: !isProductionEnv(process.env),
  },

  async headers() {
    const rules: { source: string; headers: { key: string; value: string }[] }[] = [];
    const security = securityHeaders(process.env);
    if (security.length > 0) rules.push({ source: "/:path*", headers: security });
    // Outside production nothing may be indexed, whatever a page's own robots
    // meta says (tech-design §3.1). Like robots.txt, this follows NIVAS_ENV at
    // build time: build once per environment.
    if (!isProductionEnv(process.env)) {
      rules.push({ source: "/:path*", headers: [{ ...NON_PRODUCTION_ROBOTS_HEADER }] });
    }
    return rules;
  },
};

export default function config(phase: string): NextConfig {
  // Canonicals, sitemaps and JSON-LD are inlined from NEXT_PUBLIC_SITE_URL at
  // build time: a production build without it fails here (DEC-03).
  assertSiteUrlForBuild(process.env, phase === PHASE_PRODUCTION_BUILD);
  return nextConfig;
}
