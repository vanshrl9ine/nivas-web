import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";
import { ArrowRight } from "lucide-react";

import { GetAlertsButton } from "@/components/discovery/get-alerts-button";
import { AtAGlance } from "@/components/city/guide/at-a-glance";
import { GuideFaq } from "@/components/city/guide/guide-faq";
import { guideFaq, type GuidePlace } from "@/components/city/guide/guide-text";
import { CitySwitcher } from "@/components/city/city-switcher";
import { HomeSearchForm } from "@/components/city/home-search-form";
import { HomeSections } from "@/components/city/home-sections";
import { Breadcrumbs, crumbsForJsonLd, type Crumb } from "@/components/listing/breadcrumbs";
import { JsonLd } from "@/components/seo/json-ld";
import { ShareButton } from "@/components/share/share-button";
import { Button } from "@/components/ui/button";
import type { ListingType } from "@/lib/api/types";
import type { LocalityFacetBucket } from "@/lib/api/types-seo";
import { getCities, getCityHome, getPlace, getSearchStats, getSitemapBuckets, searchListings } from "@/lib/server/api";
import type { FacetGroup } from "@/lib/seo/facets";
import { cityHubDescription, cityHubTitle, landingLinkLabel } from "@/lib/seo/hub-text";
import { cityCounts, isCityIndexable } from "@/lib/seo/indexability";
import { breadcrumbs, faqPage, graph, itemList } from "@/lib/seo/jsonld";
import { metadataUnlessNotFound, pageMetadata, ROBOTS_INDEX, ROBOTS_NOINDEX_FOLLOW } from "@/lib/seo/metadata";
import { canonicalUrl, cityPath, isSlug, landingPath, localityPath, organicListingPaths, searchPathFor } from "@/lib/seo/urls";

export const revalidate = 300;

/** No city is pre-rendered at build; each is rendered on first request and kept for 300 s. */
export function generateStaticParams(): { city: string }[] {
  return [];
}

type Params = Promise<{ city: string }>;

const LANDING_LINKS: { listingType: ListingType; group: FacetGroup }[] = [
  { listingType: "RENT", group: "properties" },
  { listingType: "RENT", group: "flats" },
  { listingType: "SALE", group: "properties" },
  { listingType: "SALE", group: "flats" },
];

/**
 * The city and everything the page shows, resolved before any JSX so 404 and
 * 308 are real status codes (no `loading.tsx` on this route). Shared by
 * `generateMetadata` and the page: one set of requests per render.
 */
const loadCity = cache(async (segment: string) => {
  const place = await getPlace(segment);
  if (!place.ok) notFound();
  // The proxy 308s moved places first (W2-QA2-FE1-5); this is the fallback when its lookup fails.
  if (place.data.state === "MOVED") permanentRedirect(cityPath(place.data.city.slug));
  const city = place.data.city;
  if (city.slug !== segment) permanentRedirect(cityPath(city.slug));

  const [home, search, cities, stats] = await Promise.all([
    getCityHome(city.slug),
    searchListings({ city: city.slug, size: 1 }),
    getCities(),
    // The guide (FE1-14) is secondary: on error the hub renders without it.
    getSearchStats(city.slug).catch(() => null),
  ]);
  if (!home.ok) notFound();
  if (!search.ok) throw new Error(`search for city ${city.slug} answered ${search.status}`);

  const localities = (search.data.facets.localities ?? []).filter(
    (bucket: LocalityFacetBucket) => bucket.count > 0 && isSlug(bucket.urlSlug),
  );
  return {
    city,
    home: home.data,
    activeCount: search.data.results.totalElements,
    localities,
    cities: cities.ok ? cities.data.filter((c) => c.active) : [],
    stats,
  };
});

export async function generateMetadata(props: { params: Params }): Promise<Metadata> {
  // A 404 is thrown by the page, never from here (PM-SEEKER-05).
  return metadataUnlessNotFound(() => hubMetadata(props));
}

async function hubMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { city: segment } = await params;
  const { city, activeCount, localities } = await loadCity(segment);
  return pageMetadata({
    title: cityHubTitle(city.name),
    description: cityHubDescription(
      city.name,
      activeCount,
      localities.map((l) => l.label),
    ),
    path: cityPath(city.slug),
    robots: isCityIndexable(activeCount) ? ROBOTS_INDEX : ROBOTS_NOINDEX_FOLLOW,
    generatedImage: true,
  });
}

/**
 * `/city/{c}`: the city hub, server-rendered (ISR 300). The takeover and
 * featured homes render through fe2's `PromotedSlot`, which labels them and
 * counts impressions and clicks on the shared beacon.
 */
export default async function CityHubPage({ params }: { params: Params }) {
  const { city: segment } = await params;
  const { city, home, activeCount, localities, cities, stats } = await loadCity(segment);
  const guidePlace: GuidePlace = { name: city.name, fullName: city.name, kind: "city" };
  // An empty city links to the cities that have homes (the bucket roll-up is cached; fails to none).
  const launched =
    activeCount === 0
      ? await getSitemapBuckets()
          .then((buckets) => {
            const counts = cityCounts(buckets);
            return cities.filter((c) => c.slug !== city.slug && (counts.get(c.slug) ?? 0) > 0);
          })
          .catch(() => [])
      : [];
  const faq = stats ? guideFaq(guidePlace, stats) : [];
  const hasHomes = home.sections.some((section) => section.listings.length > 0);
  // ItemList: organic rails only; promoted homes never reach structured data.
  const organic = home.sections.filter((section) => section.kind === "ORGANIC").flatMap((section) => section.listings);

  // One trail for the visible breadcrumbs and the BreadcrumbList (W2-QA2-FE1-2).
  const crumbs: Crumb[] = [{ name: "Home", href: "/" }, { name: city.name }];

  return (
    <div className="mx-auto max-w-7xl space-y-10 px-4 py-8">
      <JsonLd
        data={graph(
          breadcrumbs(crumbsForJsonLd(crumbs)),
          itemList([...new Set(organicListingPaths(organic))]),
          faq.length > 0 ? faqPage(faq) : null,
        )}
      />
      <header className="space-y-4">
        <Breadcrumbs items={crumbs} />
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm text-muted-foreground">Homes in</p>
            <h1 className="text-3xl font-bold tracking-tight">{city.name}</h1>
            {activeCount > 0 && (
              <p className="mt-1 text-sm text-muted-foreground">
                {activeCount.toLocaleString("en-IN")} {activeCount === 1 ? "home" : "homes"} for rent and sale
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ShareButton
              url={canonicalUrl(cityPath(city.slug))}
              title={cityHubTitle(city.name)}
              contentType="city"
              itemId={cityPath(city.slug)}
            />
            <Button asChild variant="outline">
              <Link href={searchPathFor({ city: city.name })}>
                See all homes in {city.name}
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            </Button>
          </div>
        </div>
        <HomeSearchForm city={city.name} placeholder={`Search in ${city.name}`} />
        <CitySwitcher cities={cities} current={city.slug} />
      </header>

      {hasHomes ? (
        <HomeSections sections={home.sections} listName="city_hub" />
      ) : activeCount === 0 ? (
        <NotInCityYet cityName={city.name} citySlug={city.slug} launched={launched} />
      ) : (
        <p className="rounded-lg border border-dashed p-10 text-center text-muted-foreground">
          No homes are listed in {city.name} yet.
        </p>
      )}

      {localities.length > 0 && (
        <section aria-labelledby="localities" className="space-y-4">
          <h2 id="localities" className="text-xl font-semibold">
            Localities in {city.name}
          </h2>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {localities.map((locality) => (
              <li key={locality.key}>
                <Link
                  href={localityPath(city.slug, locality.urlSlug)}
                  className="flex justify-between gap-2 rounded-md border px-3 py-2 text-sm hover:bg-accent"
                >
                  <span>{locality.label}</span>
                  <span className="text-muted-foreground">{locality.count.toLocaleString("en-IN")}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {stats && <AtAGlance place={guidePlace} stats={stats} />}

      <nav aria-labelledby="browse-landings" className="space-y-3">
        <h2 id="browse-landings" className="text-xl font-semibold">
          Rent or buy in {city.name}
        </h2>
        <ul className="flex flex-wrap gap-2">
          {LANDING_LINKS.map((link) => {
            const href = landingPath({ ...link, citySlug: city.slug });
            if (!href) return null;
            return (
              <li key={href}>
                <Button asChild variant="outline" size="sm">
                  <Link href={href}>{landingLinkLabel(link, city.name)}</Link>
                </Button>
              </li>
            );
          })}
        </ul>
      </nav>

      <GuideFaq name={city.name} pageType="city" entries={faq} />
    </div>
  );
}

/**
 * A city in the places registry with nothing listed yet (F-22): no empty
 * grid, but a city-only daily alert ("Get notified", `city_waitlist`) and the
 * cities we are live in. The page is `noindex, follow` and out of the sitemap
 * until its first listing.
 */
function NotInCityYet({
  cityName,
  citySlug,
  launched,
}: {
  cityName: string;
  citySlug: string;
  launched: { slug: string; name: string }[];
}) {
  return (
    <section aria-labelledby="not-yet" className="space-y-4 rounded-lg border border-dashed p-8 text-center">
      <h2 id="not-yet" className="text-xl font-semibold">
        We&apos;re not in {cityName} yet
      </h2>
      <p className="mx-auto max-w-xl text-muted-foreground">
        No homes are listed in {cityName} so far. Get one email a day when the first ones are, or post your
        property free.
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <GetAlertsButton
          criteria={{ city: citySlug }}
          source="city_waitlist"
          frequency="DAILY"
          label="Get notified"
          name={`New homes in ${cityName}`}
        />
        <Button asChild variant="outline" size="sm">
          <Link href="/post-property">Post your property free</Link>
        </Button>
      </div>
      {launched.length > 0 && (
        <nav aria-label="Cities on Nivas" className="space-y-2 pt-2">
          <p className="text-sm text-muted-foreground">Homes are listed in:</p>
          <ul className="flex flex-wrap justify-center gap-2">
            {launched.map((c) => (
              <li key={c.slug}>
                <Link href={cityPath(c.slug)} className="inline-flex rounded-md border px-3 py-1.5 text-sm hover:bg-accent">
                  {c.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </section>
  );
}
