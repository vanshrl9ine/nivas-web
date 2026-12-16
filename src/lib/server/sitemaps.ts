import "server-only";

import { COMMERCIAL_TYPES } from "@/lib/seo/listing-text";
import { indexableCities, indexableLandings, indexableLocalities, type IndexablePage } from "@/lib/seo/indexability";
import {
  laterOf,
  sitemapFileName,
  sitemapIndexXml,
  urlsetXml,
  type SitemapFile,
  type SitemapUrl,
} from "@/lib/seo/sitemap-xml";
import { STATIC_PAGES } from "@/lib/seo/static-pages";
import { absoluteUrl, canonicalUrl, isRef, isSlug, listingPath } from "@/lib/seo/urls";

import { getCities, getSitemapBuckets, getSitemapListingIndex, getSitemapListingShard } from "./api";

/**
 * The sitemaps (tech-design §5), from the backend feeds: membership, counts
 * and `lastModified` are the backend's; URL formats and index thresholds are
 * the web's. Only indexable URLs: hubs and landings over their thresholds in
 * active cities, ACTIVE listings that aren't commercial (those are noindex).
 */

async function activeCities(): Promise<Set<string>> {
  const cities = await getCities();
  if (!cities.ok) throw new Error(`places/cities answered ${cities.status}`);
  return new Set(cities.data.filter((city) => city.active).map((city) => city.slug));
}

async function rollups() {
  const [buckets, cities] = await Promise.all([getSitemapBuckets(), activeCities()]);
  return {
    cities: indexableCities(buckets, cities),
    localities: indexableLocalities(buckets, cities),
    landings: indexableLandings(buckets, cities),
  };
}

const toUrls = (pages: IndexablePage[]): SitemapUrl[] =>
  pages.map((page) => ({ loc: canonicalUrl(page.path), lastmod: page.lastmod }));

const maxLastmod = (pages: IndexablePage[]) => pages.reduce<string | null>((max, page) => laterOf(max, page.lastmod), null);

/** `/sitemap.xml`: every child with lastmod = the latest of its entries. */
export async function sitemapIndex(): Promise<string> {
  const [{ cities, localities, landings }, listings] = await Promise.all([rollups(), getSitemapListingIndex()]);
  const loc = (file: SitemapFile) => absoluteUrl(`/sitemaps/${sitemapFileName(file)}`);
  const entries: { loc: string; lastmod?: string | null }[] = [{ loc: loc({ kind: "static" }) }];
  if (cities.length) entries.push({ loc: loc({ kind: "cities" }), lastmod: maxLastmod(cities) });
  if (localities.length) entries.push({ loc: loc({ kind: "localities" }), lastmod: maxLastmod(localities) });
  if (landings.length) entries.push({ loc: loc({ kind: "landings" }), lastmod: maxLastmod(landings) });
  for (const shard of listings.ok ? listings.data.shards : []) {
    if (shard.count > 0) entries.push({ loc: loc({ kind: "listings", shard: shard.shard }), lastmod: shard.lastModified });
  }
  return sitemapIndexXml(entries);
}

/** One child sitemap, or null for a file that doesn't exist (404). */
export async function sitemapFile(file: SitemapFile): Promise<string | null> {
  switch (file.kind) {
    case "static":
      return urlsetXml(STATIC_PAGES.map((page) => ({ loc: canonicalUrl(page.path) })));
    case "cities":
      return urlsetXml(toUrls((await rollups()).cities));
    case "localities":
      return urlsetXml(toUrls((await rollups()).localities));
    case "landings":
      return urlsetXml(toUrls((await rollups()).landings));
    case "listings": {
      const shard = await getSitemapListingShard(file.shard);
      if (!shard.ok) return null;
      const urls = shard.data.items
        .filter((item) => !COMMERCIAL_TYPES.has(item.propertyType) && isRef(item.ref) && isSlug(item.slug))
        .map((item) => ({
          loc: canonicalUrl(listingPath({ ref: item.ref, slug: item.slug })),
          lastmod: item.lastModified,
          images: item.images,
        }));
      return urlsetXml(urls);
    }
  }
}
