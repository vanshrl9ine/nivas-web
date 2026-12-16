import { SITEMAP_HEADERS } from "@/lib/seo/sitemap-xml";
import { sitemapIndex } from "@/lib/server/sitemaps";

/**
 * `/sitemap.xml`: the sitemap index. Rendered per request (never at build, so
 * a build needs no API); the feeds behind it are cached for 900 s and the
 * response for an hour at the CDN.
 */
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  return new Response(await sitemapIndex(), { headers: SITEMAP_HEADERS });
}
