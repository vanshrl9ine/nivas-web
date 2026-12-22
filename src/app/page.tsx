import type { Metadata } from "next";
import Link from "next/link";

import { CityTiles } from "@/components/city/city-tiles";
import { HomeSearchForm } from "@/components/city/home-search-form";
import { HomeSections } from "@/components/city/home-sections";
import { RecentlyViewed } from "@/components/city/recently-viewed";
import { JsonLd } from "@/components/seo/json-ld";
import { Button } from "@/components/ui/button";
import { getCities, getHome, getSitemapBuckets } from "@/lib/server/api";
import { cityCounts } from "@/lib/seo/indexability";
import { graph, organization, webSite } from "@/lib/seo/jsonld";
import { pageMetadata, SITE_DESCRIPTION } from "@/lib/seo/metadata";
import { isBuildPhase } from "@/lib/seo/site-env";
import { landingPath, searchPathFor } from "@/lib/seo/urls";

export const revalidate = 300;

export const metadata: Metadata = pageMetadata({
  title: "Nivas: flats and houses to rent and buy in India",
  absoluteTitle: true,
  description: SITE_DESCRIPTION,
  path: "/",
});

/** Crawlable shortcuts: landings where the grammar has one, `/search` otherwise. */
const QUICK_LINKS: { label: string; href: string }[] = [
  {
    label: "2 BHK flats for rent in Koramangala",
    href:
      landingPath({ listingType: "RENT", group: "flats", bedrooms: 2, citySlug: "bengaluru", localityUrlSlug: "koramangala" }) ??
      "/search",
  },
  { label: "Villas for sale", href: searchPathFor({ listingType: "SALE", propertyTypes: ["VILLA"] }) },
  {
    label: "Homes for rent in Pune",
    href: landingPath({ listingType: "RENT", group: "properties", citySlug: "pune" }) ?? "/search",
  },
];

/**
 * `/`: server-rendered hero, launch-city tiles and national rails (ISR 300).
 * Only the search box and the visitor's own recently-viewed trail are client
 * islands. "Near me" is gone: it linked to fixed coordinates, not the visitor's.
 */
export default async function HomePage() {
  // `next build` prerenders this route: it gets the shell only, and the first
  // revalidation (≤ 300 s) fills in the rails, so a build never needs an API.
  const shell = isBuildPhase();
  const [home, cities, buckets] = shell
    ? [null, null, []]
    : await Promise.all([
        getHome(),
        getCities(),
        // Counts decorate the tiles; the page is complete without them.
        getSitemapBuckets().catch(() => []),
      ]);
  const sections = home?.ok ? home.data.sections : [];
  const activeCities = cities?.ok ? cities.data.filter((city) => city.active) : [];
  const hasListings = sections.some((section) => section.kind === "ORGANIC" && section.listings.length > 0);

  return (
    <div>
      <JsonLd data={graph(organization(), webSite())} />
      <section className="border-b bg-gradient-to-b from-muted/50 to-background">
        <div className="mx-auto max-w-4xl px-4 py-20 text-center">
          <h1 className="text-balance text-4xl font-bold tracking-tight sm:text-5xl">Find your next home</h1>
          <p className="mx-auto mt-4 max-w-2xl text-balance text-lg text-muted-foreground">
            Flats, houses and villas to rent or buy, from owners and agents. Save a search and we will tell you when
            something new matches.
          </p>
          <HomeSearchForm className="mx-auto mt-8" />
          <ul className="mt-4 flex flex-wrap justify-center gap-2">
            {QUICK_LINKS.map((item) => (
              <li key={item.label}>
                <Button asChild variant="outline" size="sm">
                  <Link href={item.href}>{item.label}</Link>
                </Button>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-12 px-4 py-12">
        <CityTiles cities={activeCities} counts={cityCounts(buckets)} />

        <HomeSections sections={sections} listName="home" />

        {!shell && !hasListings && (
          <div className="rounded-lg border border-dashed py-12 text-center">
            <p className="font-medium">No listings yet</p>
            <p className="mt-1 text-sm text-muted-foreground">Be the first: listing a property is free.</p>
            <Button asChild size="sm" className="mt-4">
              <Link href="/register?role=OWNER">Post property — free</Link>
            </Button>
          </div>
        )}

        <RecentlyViewed />
      </div>
    </div>
  );
}
