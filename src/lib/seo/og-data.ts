import "server-only";

import { formatNumber } from "@/lib/format";
import { getCities, getListing, getPlace, searchListings } from "@/lib/server/api";

import { landingSearchCriteria, parseFacet, type LandingCriteria, type LandingSection } from "./facets";
import { landingHeading, placeLabel } from "./landing";
import { publicImageUrl } from "./images";
import { listingPlace, listingPriceText, listingSubject } from "./listing-text";
import type { OgCard } from "./og-image";
import { landingPath, parseListingSegment } from "./urls";

/**
 * What each share image says (FE1-15), from the same API reads as the pages
 * (cached, so an OG request after a page view costs nothing). Null where the
 * page itself would not be a 200 (unknown, closed, moved or non-canonical
 * URLs): the image route then answers 404.
 */

function homes(count: number): string {
  return `${formatNumber(count)} ${count === 1 ? "home" : "homes"}`;
}

/** Price, "2 BHK Apartment for rent", "Koramangala, Bengaluru"; the photo's URL to fetch. */
export async function listingCard(segment: string): Promise<(Omit<OgCard, "photo"> & { photoUrl: string | null }) | null> {
  const parsed = parseListingSegment(segment);
  if (!parsed || parsed.kind === "legacy-id") return null;
  const result = await getListing(parsed.ref);
  // 410 (closed) and 404 both end here: a closed listing has no share image.
  if (!result.ok || result.data.status !== "ACTIVE") return null;
  const listing = result.data;
  const cover = [...listing.images].sort((a, b) => a.position - b.position)[0];
  return {
    eyebrow: listingPriceText(listing.price, listing.listingType),
    title: `${listingSubject(listing)} for ${listing.listingType === "RENT" ? "rent" : "sale"}`,
    subtitle: listingPlace(listing),
    // The uploaded 1200×630 derivative when there is one, else the cover (BE1-14).
    photoUrl: cover ? publicImageUrl(cover.og ?? cover.url) : null,
  };
}

/** "Homes in Bengaluru" · "20 homes for rent and sale". */
export async function cityCard(citySegment: string, localitySegment?: string): Promise<Omit<OgCard, "photo"> | null> {
  const place = await getPlace(citySegment, localitySegment);
  if (!place.ok || place.data.state === "MOVED") return null;
  const { city, locality } = place.data;
  if (city.slug !== citySegment) return null;
  if (localitySegment !== undefined && locality?.urlSlug !== localitySegment) return null;
  const search = await searchListings({
    city: city.slug,
    ...(locality ? { localitySlugs: [locality.slug] } : {}),
    size: 1,
  });
  const count = search.ok ? search.data.results.totalElements : 0;
  return {
    title: `Homes in ${placeLabel(city.name, locality?.name)}`,
    subtitle: count > 0 ? `${homes(count)} for rent and sale` : null,
  };
}

/** "Flats for Rent in Koramangala, Bengaluru" · "14 homes". */
export async function landingCard(section: LandingSection, facet: string): Promise<Omit<OgCard, "photo"> | null> {
  const cities = await getCities();
  if (!cities.ok) return null;
  const parsed = parseFacet(section, facet, cities.data.map((city) => city.slug));
  if (!parsed) return null;
  const place = await getPlace(parsed.citySlug, parsed.localityUrlSlug ?? undefined);
  if (!place.ok || place.data.state === "MOVED") return null;
  const { city, locality } = place.data;
  if (parsed.localityUrlSlug && !locality) return null;
  const criteria: LandingCriteria = { ...parsed, citySlug: city.slug, localityUrlSlug: locality?.urlSlug ?? null };
  if (landingPath(criteria) !== `/${section}/${facet}`) return null;
  const search = await searchListings({
    ...landingSearchCriteria(criteria, { citySlug: city.slug, localitySlug: locality?.slug }),
    size: 1,
  });
  const count = search.ok ? search.data.results.totalElements : 0;
  return {
    title: landingHeading(criteria, placeLabel(city.name, locality?.name)),
    subtitle: count > 0 ? homes(count) : null,
  };
}
