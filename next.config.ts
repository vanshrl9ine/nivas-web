import type { NextConfig } from "next";

// Relative import: next.config.ts is compiled on its own, without the "@/" alias.
import { securityHeaders } from "./src/lib/security/headers";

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

export default nextConfig;
