import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";

import { AtAGlance } from "@/components/city/guide/at-a-glance";
import { GuideFaq } from "@/components/city/guide/guide-faq";
import { guideFaq, type GuidePlace } from "@/components/city/guide/guide-text";
import { NearbyLocalities } from "@/components/city/guide/nearby-localities";
import { GetAlertsButton } from "@/components/discovery/get-alerts-button";
import { NoResultsHelp } from "@/components/discovery/no-results-help";
import { ListingsLanding, type LandingLink } from "@/components/landing/listings-landing";
import type { LocalityFacetBucket } from "@/lib/api/types-seo";
import { getPromoted } from "@/lib/placements/serve";
import { getNearbyLocalities, getPlace, getSearchStats, RELAX_BELOW, relaxationsFor, searchListings } from "@/lib/server/api";
import type { LandingCriteria } from "@/lib/seo/facets";
import { landingLinkLabel } from "@/lib/seo/hub-text";
import { isListIndexable } from "@/lib/seo/indexability";
import { faqPage } from "@/lib/seo/jsonld";
import {
  LANDING_PAGE_SIZE,
  landingPageCount,
  localityHubDescription,
  localityHubIntro,
  localityHubTitle,
} from "@/lib/seo/landing";
import { metadataUnlessNotFound, pageMetadata, ROBOTS_INDEX, ROBOTS_NOINDEX_FOLLOW } from "@/lib/seo/metadata";
import { canonicalUrl, cityPath, isSlug, landingPath, localityPath } from "@/lib/seo/urls";

export const revalidate = 600;

/** The hub shows at most two promoted cards (§A4.2). */
const LOCALITY_TOP_MAX = 2;

export function generateStaticParams(): { locality: string }[] {
  return [];
}

type Params = Promise<{ city: string; locality: string }>;

const HUB_LANDINGS: Pick<LandingCriteria, "listingType" | "group">[] = [
  { listingType: "RENT", group: "properties" },
  { listingType: "RENT", group: "flats" },
  { listingType: "SALE", group: "properties" },
  { listingType: "SALE", group: "flats" },
];

/**
 * The locality and its first page of organic results, resolved before any
 * JSX. The hub is not paginated (ISR 600); "see all" goes to the rent and buy
 * landings of the locality, which are.
 */
const loadLocality = cache(async (citySegment: string, localitySegment: string) => {
  const place = await getPlace(citySegment, localitySegment);
  if (!place.ok) notFound();
  // The proxy 308s moved places first (W2-QA2-FE1-5); this is the fallback when its lookup fails.
  if (place.data.state === "MOVED") {
    permanentRedirect(localityPath(place.data.city.slug, place.data.locality?.urlSlug ?? localitySegment));
  }
  const { city, locality } = place.data;
  if (!locality) notFound();
  const path = localityPath(city.slug, locality.urlSlug);
  if (path !== `/city/${citySegment}/${localitySegment}`) permanentRedirect(path);

  const base = { city: city.slug, localitySlugs: [locality.slug] };
  const [all, rent, sale, cityWide, stats, nearbyLocalities] = await Promise.all([
    searchListings({ ...base, size: LANDING_PAGE_SIZE }),
    searchListings({ ...base, listingType: "RENT", size: 1 }),
    searchListings({ ...base, listingType: "SALE", size: 1 }),
    searchListings({ city: city.slug, size: 1 }),
    // The guide (FE1-14) is secondary: on error the hub renders without it.
    getSearchStats(city.slug, locality.slug).catch(() => null),
    getNearbyLocalities(locality.slug).catch(() => []),
  ]);
  if (!all.ok) throw new Error(`locality search ${path} answered ${all.status}`);

  const nearby = (cityWide.ok ? cityWide.data.facets.localities ?? [] : []).filter(
    (bucket: LocalityFacetBucket) => bucket.count > 0 && isSlug(bucket.urlSlug) && bucket.urlSlug !== locality.urlSlug,
  );
  return {
    city,
    locality,
    path,
    count: all.data.results.totalElements,
    cards: all.data.results.content,
    rentCount: rent.ok ? rent.data.results.totalElements : 0,
    saleCount: sale.ok ? sale.data.results.totalElements : 0,
    minRent: rent.ok ? rent.data.priceStats?.min ?? null : null,
    minSalePrice: sale.ok ? sale.data.priceStats?.min ?? null : null,
    nearby: nearby.slice(0, 8),
    stats,
    nearbyLocalities,
  };
});

export async function generateMetadata(props: { params: Params }): Promise<Metadata> {
  // A 404 is thrown by the page, never from here (PM-SEEKER-05).
  return metadataUnlessNotFound(() => hubMetadata(props));
}

async function hubMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { city: citySegment, locality: localitySegment } = await params;
  const data = await loadLocality(citySegment, localitySegment);
  return pageMetadata({
    title: localityHubTitle(data.locality.name, data.city.name),
    description: localityHubDescription({
      localityName: data.locality.name,
      cityName: data.city.name,
      count: data.count,
      minRent: data.minRent,
      minSalePrice: data.minSalePrice,
    }),
    path: data.path,
    robots: isListIndexable(data.count) ? ROBOTS_INDEX : ROBOTS_NOINDEX_FOLLOW,
    generatedImage: true,
  });
}

/** `/city/{c}/{l}`: the locality hub (ISR 600). */
export default async function LocalityHubPage({ params }: { params: Params }) {
  const { city: citySegment, locality: localitySegment } = await params;
  const { city, locality, count, cards, rentCount, saleCount, minRent, minSalePrice, nearby, stats, nearbyLocalities } =
    await loadLocality(citySegment, localitySegment);
  const place = `${locality.name}, ${city.name}`;
  const hubPath = localityPath(city.slug, locality.urlSlug);
  const guidePlace: GuidePlace = { name: locality.name, fullName: place, kind: "locality" };
  // No FAQ on a thin hub: it stays noindex and says nothing it can't back with numbers.
  const faq = stats && isListIndexable(count) ? guideFaq(guidePlace, stats, nearbyLocalities) : [];
  const hasNearby = nearbyLocalities.some((l) => l.liveListings > 0);
  const criteria = { city: city.slug, localitySlugs: [locality.slug] };
  // FE1-10: at most two LOCALITY_TOP cards on the hub; FE1-16: a thin hub asks how to widen. Both fail open.
  const [promoted, relaxations] = await Promise.all([
    getPromoted({ ...criteria, surfaces: ["LOCALITY_TOP"] }),
    count < RELAX_BELOW ? relaxationsFor(criteria).catch(() => null) : Promise.resolve(null),
  ]);
  const heading = localityHubTitle(locality.name, city.name);

  const intro = localityHubIntro({ place, count, rentCount, saleCount, minRent, minSalePrice });

  const landingLinks = HUB_LANDINGS.flatMap((link): LandingLink[] => {
    const criteria: LandingCriteria = { ...link, citySlug: city.slug, localityUrlSlug: locality.urlSlug };
    const href = landingPath(criteria);
    return href ? [{ label: landingLinkLabel(link, locality.name), href }] : [];
  });
  const nearbyLinks = nearby.map((bucket) => ({
    label: bucket.label,
    href: localityPath(city.slug, bucket.urlSlug),
    note: bucket.count.toLocaleString("en-IN"),
  }));

  return (
    <ListingsLanding
      breadcrumbs={[
        { name: "Home", href: "/" },
        { name: city.name, href: cityPath(city.slug) },
        { name: locality.name },
      ]}
      heading={heading}
      actions={<GetAlertsButton criteria={criteria} source="locality_hub" name={heading} />}
      help={
        relaxations ? (
          <NoResultsHelp
            relaxations={relaxations}
            criteria={{ ...criteria, city: city.name }}
            mode="landing"
            alertName={heading}
            showAlert={false}
          />
        ) : null
      }
      share={{ url: canonicalUrl(hubPath), contentType: "locality", itemId: hubPath }}
      intro={intro}
      cards={cards}
      promoted={{ top: promoted.top.slice(0, LOCALITY_TOP_MAX), sidebar: [] }}
      listName="locality_hub"
      page={1}
      totalPages={landingPageCount(Math.min(count, LANDING_PAGE_SIZE))}
      hrefFor={() => localityPath(city.slug, locality.urlSlug)}
      emptyText={`No homes are listed in ${place} right now. Try a nearby locality.`}
      guide={
        <>
          {stats && <AtAGlance place={guidePlace} stats={stats} />}
          <NearbyLocalities citySlug={city.slug} name={locality.name} nearby={nearbyLocalities} />
          <GuideFaq name={locality.name} pageType="locality" entries={faq} />
        </>
      }
      jsonLd={faq.length > 0 ? [faqPage(faq)] : []}
      linkGroups={[
        { title: `Rent or buy in ${locality.name}`, links: landingLinks },
        // The nearest localities by distance replace the city's facet list when the guide has them.
        { title: `Nearby in ${city.name}`, links: hasNearby ? [] : nearbyLinks },
        { title: "More in this city", links: [{ label: `Property in ${city.name}`, href: cityPath(city.slug) }] },
      ]}
    />
  );
}
