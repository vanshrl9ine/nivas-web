import type { MetadataRoute } from "next";

import { robotsFor } from "@/lib/seo/robots";

/**
 * robots.txt. Built once per environment like the rest of the site: set
 * NIVAS_ENV (and NEXT_PUBLIC_SITE_URL) at build time; the same value decides
 * the `X-Robots-Tag` header in next.config.ts, so the two always agree.
 */
export default function robots(): MetadataRoute.Robots {
  return robotsFor(process.env);
}
