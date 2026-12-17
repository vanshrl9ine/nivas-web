import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";

import type { PromotedParams, SearchCriteria, ServableSurface } from "@/lib/api/types";
import type { LocalityFacetBucket } from "@/lib/api/types-seo";
import { getPromoted } from "@/lib/placements/serve";
import { getCities, getPlace, RELAX_BELOW, relaxationsFor, searchListings } from "@/lib/server/api";
import { alternativeSplits, landingSearchCriteria, parseFacet, type LandingCriteria, type LandingSection } from "@/lib/seo/facets";
import { isListIndexable } from "@/lib/seo/indexability";
import {
  bhkSiblings,
  hasFilterParams,
  LANDING_PAGE_SIZE,
  landingDescription,
  landingHeading,
  landingIntro,
  landingPageCount,
  landingTitle,
  parsePageParam,
  placeLabel,
  purposeSwitch,
  type SearchParamsRecord,
} from "@/lib/seo/landing";
import { metadataUnlessNotFound, pageMetadata, ROBOTS_INDEX, ROBOTS_NOINDEX_FOLLOW } from "@/lib/seo/metadata";
import { canonicalUrl, cityPath, isSlug, landingPath, localityPath, searchPathFor } from "@/lib/seo/urls";

import { GetAlertsButton } from "@/components/discovery/get-alerts-button";
import { NoResultsHelp } from "@/components/discovery/no-results-help";

import { ListingsLanding, type LandingLink } from "./listings-landing";

export interface LandingRouteProps {
  params: Promise<{ facet: string }>;
  searchParams: Promise<SearchParamsRecord>;
}

function withPage(path: string, page: number): string {
  return page >= 2 ? `${path}?page=${page}` : path;
}

/**
 * Everything a rent/buy landing shows, resolved before any JSX so 404, 301
 * and 308 are real status codes. Organic search only (promoted results never
 * feed the heading, counts, intro or index decision).
 */
const loadLanding = cache(async (section: LandingSection, facet: string, pageValue: string | string[] | undefined) => {
  const page = parsePageParam(pageValue);
  if (page === null) notFound();

  const cities = await getCities();
  if (!cities.ok) notFound();
  const first = parseFacet(section, facet, cities.data.map((city) => city.slug));
  if (!first) notFound();
  let parsed = first;

  const found = (result: Awaited<ReturnType<typeof getPlace>>, localityUrlSlug: string | null) =>
    result.ok && (!localityUrlSlug || result.data.locality !== null);
  let place = await getPlace(parsed.citySlug, parsed.localityUrlSlug ?? undefined);
  if (!found(place, parsed.localityUrlSlug)) {
    // A city alias in a locality landing ("koramangala-bangalore", "saket-new-delhi"): 308 below (W1-FE1-6).
    for (const split of alternativeSplits(parsed)) {
      const tried = await getPlace(split.citySlug, split.localityUrlSlug);
      if (found(tried, split.localityUrlSlug)) {
        place = tried;
        parsed = { ...parsed, ...split };
        break;
      }
    }
  }
  if (!place.ok) notFound();
  if (place.data.state === "MOVED") {
    const moved = landingPath({
      ...parsed,
      citySlug: place.data.city.slug,
      localityUrlSlug: place.data.locality?.urlSlug ?? parsed.localityUrlSlug,
    });
    if (!moved) notFound();
    permanentRedirect(withPage(moved, page));
  }
  const { city, locality } = place.data;
  if (parsed.localityUrlSlug && !locality) notFound();

  const criteria: LandingCriteria = {
    listingType: parsed.listingType,
    group: parsed.group,
    bedrooms: parsed.bedrooms,
    byOwner: parsed.byOwner,
    citySlug: city.slug,
    localityUrlSlug: locality?.urlSlug ?? null,
  };
  const path = landingPath(criteria);
  if (!path) notFound();
  if (path !== `/${section}/${facet}`) permanentRedirect(withPage(path, page));

  const search: SearchCriteria = landingSearchCriteria(criteria, { citySlug: city.slug, localitySlug: locality?.slug });
  const [result, cityWide] = await Promise.all([
    searchListings({ ...search, page: page - 1, size: LANDING_PAGE_SIZE }),
    // Nearby localities for a locality landing: the same landing city-wide.
    locality
      ? searchListings({ ...search, localitySlugs: undefined, size: 1 })
      : Promise.resolve(null),
  ]);
  if (!result.ok) throw new Error(`landing search ${path} answered ${result.status}`);

  const count = result.data.results.totalElements;
  const totalPages = landingPageCount(count);
  if (page > totalPages) notFound();

  const usable = (buckets: LocalityFacetBucket[] | undefined) =>
    (buckets ?? []).filter((bucket) => bucket.count > 0 && isSlug(bucket.urlSlug));
  const localities = usable(result.data.facets.localities);
  const nearby = cityWide?.ok
    ? usable(cityWide.data.facets.localities).filter((bucket) => bucket.urlSlug !== locality?.urlSlug)
    : localities;

  return {
    section,
    page,
    path,
    criteria,
    search,
    city,
    locality,
    place: placeLabel(city.name, locality?.name),
    count,
    totalPages,
    cards: result.data.results.content,
    priceStats: result.data.priceStats,
    localities,
    nearby: nearby.slice(0, 8),
  };
});

/**
 * Paid placements for a landing (FE1-10): page 1 asks for the top slots
 * (LOCALITY_TOP and SEARCH_TOP) and the sidebar, later pages for the sidebar
 * only, with the page's own organic criteria (so a buy landing never gets a
 * rent placement, and a by-owner landing passes sellerType=OWNER). Fails open:
 * `getPromoted` answers empty on error or after its 500 ms budget.
 */
export function promotedParamsFor(search: SearchCriteria, page: number): PromotedParams {
  const surfaces: ServableSurface[] = page === 1 ? ["LOCALITY_TOP", "SEARCH_TOP", "SEARCH_SIDEBAR"] : ["SEARCH_SIDEBAR"];
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { page: _page, size: _size, sort: _sort, ...criteria } = search;
  return { ...criteria, surfaces };
}

/**
 * The by-owner twin of a landing and back (FE1-13): a followed link between
 * two grammar URLs. Null where the grammar has no by-owner form (offices,
 * shops), so `refinements` keeps its `/search` owner filter there.
 */
export function ownerSibling(criteria: LandingCriteria): LandingLink | null {
  const href = landingPath({ ...criteria, byOwner: !criteria.byOwner });
  if (!href) return null;
  return { label: criteria.byOwner ? "All listings, owners and agents" : "Only owner listings", href };
}

/**
 * Refinements the landing grammar can't express, as `/search` links (noindex
 * and disallowed). The search page filters on the city's display name.
 */
function refinements(search: SearchCriteria, cityName: string, ownerLanding: boolean): LandingLink[] {
  const base: SearchCriteria = { ...search, city: cityName };
  return [
    { label: "Furnished", href: searchPathFor({ ...base, furnishing: ["FULLY_FURNISHED"] }) },
    { label: "Semi-furnished", href: searchPathFor({ ...base, furnishing: ["SEMI_FURNISHED"] }) },
    ...(search.sellerType || ownerLanding
      ? []
      : [{ label: "Owner only", href: searchPathFor({ ...base, sellerType: "OWNER" as const }) }]),
    { label: "Lowest price first", href: searchPathFor({ ...base, sort: "PRICE_ASC" }) },
    { label: "Newest first", href: searchPathFor({ ...base, sort: "NEWEST" }) },
  ];
}

export async function landingMetadata(section: LandingSection, props: LandingRouteProps): Promise<Metadata> {
  // A 404 is thrown by the page, never from here (PM-SEEKER-05).
  return metadataUnlessNotFound(() => landingPageMetadata(section, props));
}

async function landingPageMetadata(section: LandingSection, props: LandingRouteProps): Promise<Metadata> {
  const [{ facet }, searchParams] = await Promise.all([props.params, props.searchParams]);
  const data = await loadLanding(section, facet, searchParams.page);
  const indexable = isListIndexable(data.count) && !hasFilterParams(searchParams);
  return pageMetadata({
    title: landingTitle(data.criteria, data.place, data.page),
    description: landingDescription(
      data.criteria,
      data.place,
      data.count,
      data.priceStats?.min ?? null,
      data.page,
      landingPageCount(data.count),
    ),
    path: data.path,
    page: data.page,
    robots: indexable ? ROBOTS_INDEX : ROBOTS_NOINDEX_FOLLOW,
    // `/{section}/[facet]/opengraph-image.tsx` (FE1-15).
    generatedImage: true,
  });
}

export async function LandingRoute({ section, ...props }: LandingRouteProps & { section: LandingSection }) {
  const [{ facet }, searchParams] = await Promise.all([props.params, props.searchParams]);
  const data = await loadLanding(section, facet, searchParams.page);
  const { criteria, city, locality } = data;
  // After the place and page resolved: a 404 or redirect never asks for promotion.
  // A thin landing also asks how to widen it (FE1-16); both fail open.
  const [promoted, relaxations] = await Promise.all([
    getPromoted(promotedParamsFor(data.search, data.page)),
    data.count < RELAX_BELOW ? relaxationsFor(data.search).catch(() => null) : Promise.resolve(null),
  ]);
  const heading = landingHeading(criteria, data.place);

  const linkTo = (target: LandingCriteria, label: string, note?: string): LandingLink | null => {
    const href = landingPath(target);
    return href ? { label, href, note } : null;
  };
  const present = (links: (LandingLink | null)[]) => links.filter((link): link is LandingLink => link !== null);

  const other = purposeSwitch(criteria);
  const owners = ownerSibling(criteria);
  const placeLinks = present(
    data.nearby.map((bucket) =>
      linkTo({ ...criteria, localityUrlSlug: bucket.urlSlug }, bucket.label, bucket.count.toLocaleString("en-IN")),
    ),
  );

  return (
    <ListingsLanding
      breadcrumbs={[
        { name: "Home", href: "/" },
        { name: city.name, href: cityPath(city.slug) },
        ...(locality ? [{ name: locality.name, href: localityPath(city.slug, locality.urlSlug) }] : []),
        { name: heading },
      ]}
      heading={heading}
      share={{ url: canonicalUrl(data.path), contentType: "landing", itemId: data.path }}
      actions={<GetAlertsButton criteria={data.search} source="landing" name={heading} />}
      help={
        relaxations ? (
          // `/search` filters on the city's display name, like `refinements`.
          <NoResultsHelp
            relaxations={relaxations}
            criteria={{ ...data.search, city: city.name }}
            mode="landing"
            alertName={heading}
            showAlert={false}
          />
        ) : null
      }
      intro={landingIntro({
        criteria,
        place: data.place,
        count: data.count,
        minPrice: data.priceStats?.min ?? null,
        maxPrice: data.priceStats?.max ?? null,
        medianPrice: data.priceStats?.median ?? null,
        topLocalities: locality ? [] : data.localities.map((bucket) => bucket.label),
      })}
      cards={data.cards}
      promoted={{ top: data.page === 1 ? promoted.top : [], sidebar: promoted.sidebar }}
      listName="landing_results"
      page={data.page}
      totalPages={data.totalPages}
      hrefFor={(n) => withPage(data.path, n)}
      emptyText={`There are no ${heading.toLowerCase()} right now. Try a nearby area or a different size.`}
      siblingLink={owners ?? undefined}
      filterLinks={refinements(data.search, city.name, owners !== null)}
      linkGroups={[
        {
          title: "Other sizes",
          links: present(
            bhkSiblings(criteria).map((sibling) => linkTo(sibling, landingHeading(sibling, data.place))),
          ),
        },
        {
          title: criteria.listingType === "RENT" ? "Buy instead" : "Rent instead",
          links: present([other ? linkTo(other, landingHeading(other, data.place)) : null]),
        },
        { title: locality ? `Nearby in ${city.name}` : `Localities in ${city.name}`, links: placeLinks },
        {
          title: "More in this area",
          links: present([
            locality ? linkTo({ ...criteria, localityUrlSlug: null }, landingHeading(criteria, city.name)) : null,
            locality ? { label: `Homes in ${locality.name}`, href: localityPath(city.slug, locality.urlSlug) } : null,
            { label: `Property in ${city.name}`, href: cityPath(city.slug) },
          ]),
        },
      ]}
    />
  );
}
