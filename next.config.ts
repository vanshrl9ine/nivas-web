import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";

// Relative imports: next.config.ts is compiled on its own, without the "@/" alias.
import { headerRules } from "./src/lib/seo/header-rules";
import { remotePatternsFor } from "./src/lib/seo/images";
import { assertSiteUrlForBuild, isProductionEnv } from "./src/lib/seo/site-env";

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
  // NIVAS_BUILD_ENV: the NIVAS_ENV this build was made with, so `next start`
  // can refuse a production build run without NIVAS_ENV=production (fe2,
  // src/instrumentation.ts, RC-WEB-PRIVACY-SEO-2). Not a secret.
  env: {
    NIVAS_IMAGE_HOSTS: process.env.NIVAS_IMAGE_HOSTS ?? "",
    NIVAS_BUILD_ENV: process.env.NIVAS_ENV ?? "",
  },
  images: {
    remotePatterns: remotePatternsFor(process.env),
    formats: ["image/avif", "image/webp"],
    qualities: [60, 75],
    minimumCacheTTL: 86400,
    // Local and CI image hosts (the mock API) are on loopback; production never is.
    dangerouslyAllowLocalIP: !isProductionEnv(process.env),
  },

  // fe2's security headers everywhere, the non-production noindex header, and
  // no-referrer kept on /r/{token} (src/lib/seo/header-rules.ts).
  async headers() {
    return headerRules(process.env);
  },
};

export default function config(phase: string): NextConfig {
  // Canonicals, sitemaps and JSON-LD are inlined from NEXT_PUBLIC_SITE_URL at
  // build time: a production build without it fails here (DEC-03).
  assertSiteUrlForBuild(process.env, phase === PHASE_PRODUCTION_BUILD);
  return nextConfig;
}
