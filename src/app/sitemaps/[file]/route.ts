import { parseSitemapFile, SITEMAP_HEADERS } from "@/lib/seo/sitemap-xml";
import { sitemapFile } from "@/lib/server/sitemaps";

/** `/sitemaps/{static|cities|localities|landings|listings-N}.xml`; anything else 404. */
export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }): Promise<Response> {
  const parsed = parseSitemapFile((await params).file);
  const xml = parsed ? await sitemapFile(parsed) : null;
  if (xml === null) {
    return new Response("Not found\n", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=300" },
    });
  }
  return new Response(xml, { headers: SITEMAP_HEADERS });
}
