import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";

// Relative imports: next.config.ts is compiled on its own, without the "@/" alias.
import { securityHeaders } from "./src/lib/security/headers";
import { assertSiteUrlForBuild } from "./src/lib/seo/site-env";

/**
 * Next config. fe1 owns this file; the security header set comes from fe2's
 * `securityHeaders()` (backlog §1.4) and is applied to every response.
 */
const nextConfig: NextConfig = {
  // No "X-Powered-By: Next.js" (tech-design §7.1).
  poweredByHeader: false,

  async headers() {
    const security = securityHeaders(process.env);
    return security.length > 0 ? [{ source: "/:path*", headers: security }] : [];
  },
};

export default function config(phase: string): NextConfig {
  // Canonicals, sitemaps and JSON-LD are inlined from NEXT_PUBLIC_SITE_URL at
  // build time: a production build without it fails here (DEC-03).
  assertSiteUrlForBuild(process.env, phase === PHASE_PRODUCTION_BUILD);
  return nextConfig;
}
