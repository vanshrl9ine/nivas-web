import type { ListingType, PropertyType, SearchCriteria } from "@/lib/api/types";

/**
 * The facet grammar of the clean landing URLs (backlog §3.19; DEC-10 as amended
 * by DEC-14). One table, one module: landings link to each other only through it.
 *
 *   facet := [bhk "-bhk-"] group "-in-" place ["-by-owner"]
 *   place := citySlug | localityUrlSlug "-" citySlug
 *
 * `formatFacet` and `parseFacet` are exact inverses: a segment parses only if
 * formatting the result gives the same segment back, so every landing has one
 * spelling and anything else is a 404.
 */

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export const FACET_GROUPS = [
  "flats",
  "independent-houses",
  "villas",
  "studio-apartments",
  "plots",
  "office-spaces",
  "shops",
  "properties",
] as const;
export type FacetGroup = (typeof FACET_GROUPS)[number];

/** 4 means "4 or more". */
export const FACET_BHKS = [1, 2, 3, 4] as const;
export type FacetBhk = (typeof FACET_BHKS)[number];

/** The first path segment of a landing. */
export type LandingSection = "rent" | "buy";

/** Groups that take a BHK prefix. */
export const BHK_GROUPS: readonly FacetGroup[] = ["flats", "independent-houses", "villas", "properties"];

/** Groups that are sold, never rented. */
export const BUY_ONLY_GROUPS: readonly FacetGroup[] = ["plots"];

/** Commercial groups (F-44): no BHK and no by-owner variant. */
export const COMMERCIAL_GROUPS: readonly FacetGroup[] = ["office-spaces", "shops"];

/** What one clean landing URL means. */
export interface LandingCriteria {
  listingType: ListingType;
  group: FacetGroup;
  bedrooms?: FacetBhk | null;
  citySlug: string;
  /** City-relative locality slug ("koramangala"), not the global one. */
  localityUrlSlug?: string | null;
  /** `-by-owner` (F-19): only OWNER listings. */
  byOwner?: boolean;
}

export function sectionFor(listingType: ListingType): LandingSection {
  return listingType === "RENT" ? "rent" : "buy";
}

/** True when the criteria can be written as a landing URL at all. */
export function isExpressible(criteria: LandingCriteria): boolean {
  const { group, bedrooms, listingType, byOwner } = criteria;
  if (bedrooms != null && !(BHK_GROUPS.includes(group) && (FACET_BHKS as readonly number[]).includes(bedrooms))) {
    return false;
  }
  if (listingType === "RENT" && BUY_ONLY_GROUPS.includes(group)) return false;
  if (byOwner && COMMERCIAL_GROUPS.includes(group)) return false;
  // Slugs only: a city name ("New Delhi") or anything else can't be a landing.
  if (!SLUG.test(criteria.citySlug ?? "")) return false;
  if (criteria.localityUrlSlug != null && criteria.localityUrlSlug !== "" && !SLUG.test(criteria.localityUrlSlug)) {
    return false;
  }
  return true;
}

/** The facet segment, e.g. "2-bhk-flats-in-koramangala-bengaluru-by-owner", or null. */
export function formatFacet(criteria: LandingCriteria): string | null {
  if (!isExpressible(criteria)) return null;
  const parts: string[] = [];
  if (criteria.bedrooms != null) parts.push(`${criteria.bedrooms}-bhk`);
  parts.push(criteria.group, "in");
  if (criteria.localityUrlSlug) parts.push(criteria.localityUrlSlug);
  parts.push(criteria.citySlug);
  if (criteria.byOwner) parts.push("by-owner");
  return parts.join("-");
}

// -- parsing --------------------------------------------------------------------

const BY_OWNER_SUFFIX = "-by-owner";
// Longest first, so a group is never read as the prefix of a longer one.
const GROUP_ALTERNATION = [...FACET_GROUPS].sort((a, b) => b.length - a.length).join("|");
const FACET_PATTERN = new RegExp(`^(?:([0-9]+)-bhk-)?(${GROUP_ALTERNATION})-in-(.+)$`);

/** A parsed landing segment. The place still has to be resolved (`/places/resolve`). */
export interface ParsedFacet extends LandingCriteria {
  bedrooms: FacetBhk | null;
  localityUrlSlug: string | null;
  byOwner: boolean;
  /**
   * True when `citySlug` matched a known city (the longest-city-suffix rule).
   * False means the whole place was taken as a city candidate (an alias such as
   * "bangalore", or unknown): resolve decides between 308 and 404.
   */
  knownCity: boolean;
}

export function listingTypeFor(section: LandingSection): ListingType {
  return section === "rent" ? "RENT" : "SALE";
}

/**
 * Splits a place token into city and locality: the token itself when it is a
 * known city, else the longest known city `c` with the token ending in `-c`
 * (the rest is the locality). With no match the whole token is a city candidate.
 */
export function splitPlace(
  place: string,
  citySlugs: readonly string[],
): { citySlug: string; localityUrlSlug: string | null; knownCity: boolean } {
  if (citySlugs.includes(place)) return { citySlug: place, localityUrlSlug: null, knownCity: true };
  let best: string | null = null;
  for (const city of citySlugs) {
    if (place.endsWith(`-${city}`) && place.length > city.length + 1 && (best === null || city.length > best.length)) {
      best = city;
    }
  }
  if (best !== null) {
    return { citySlug: best, localityUrlSlug: place.slice(0, place.length - best.length - 1), knownCity: true };
  }
  return { citySlug: place, localityUrlSlug: null, knownCity: false };
}

/** City names and aliases are at most this many words ("navi-mumbai", "new-delhi"). */
export const MAX_CITY_WORDS = 3;

/**
 * The other ways to read a place token as `{locality}-{city}`, for when the
 * first reading finds nothing (wave-1 review W1-FE1-6): the city part may be
 * an alias ("koramangala-bangalore") or a multi-word alias whose last word is
 * a canonical city ("saket-new-delhi" read as "saket-new" + "delhi"). Longest
 * city part first, at most MAX_CITY_WORDS words, the first reading left out.
 */
export function alternativeSplits(first: {
  citySlug: string;
  localityUrlSlug: string | null;
}): { citySlug: string; localityUrlSlug: string }[] {
  const place = first.localityUrlSlug ? `${first.localityUrlSlug}-${first.citySlug}` : first.citySlug;
  const words = place.split("-");
  const splits: { citySlug: string; localityUrlSlug: string }[] = [];
  for (let cityWords = Math.min(MAX_CITY_WORDS, words.length - 1); cityWords >= 1; cityWords -= 1) {
    const citySlug = words.slice(-cityWords).join("-");
    const localityUrlSlug = words.slice(0, -cityWords).join("-");
    if (citySlug === first.citySlug && localityUrlSlug === first.localityUrlSlug) continue;
    splits.push({ citySlug, localityUrlSlug });
  }
  return splits;
}

/**
 * Parses `/rent/{facet}` or `/buy/{facet}` against the grammar (§3.19). Null is
 * a grammar violation: the page answers 404 without calling the API.
 *
 * @param citySlugs active city slugs (`GET /places/cities`), for the place split.
 */
export function parseFacet(
  section: LandingSection,
  facet: string,
  citySlugs: readonly string[],
): ParsedFacet | null {
  if (facet !== facet.toLowerCase() || !SLUG.test(facet)) return null;

  let body = facet;
  let byOwner = false;
  if (body.endsWith(BY_OWNER_SUFFIX)) {
    byOwner = true;
    body = body.slice(0, -BY_OWNER_SUFFIX.length);
  }

  const match = FACET_PATTERN.exec(body);
  if (!match) return null;
  const [, bhkText, groupText, place] = match;

  let bedrooms: FacetBhk | null = null;
  if (bhkText !== undefined) {
    const bhk = Number(bhkText);
    if (String(bhk) !== bhkText || !(FACET_BHKS as readonly number[]).includes(bhk)) return null;
    bedrooms = bhk as FacetBhk;
  }
  if (!SLUG.test(place)) return null;

  const parsed: ParsedFacet = {
    listingType: listingTypeFor(section),
    group: groupText as FacetGroup,
    bedrooms,
    byOwner,
    ...splitPlace(place, citySlugs),
  };
  // The round trip rejects every spelling the formatter would not produce
  // (a BHK on a group without one, plots for rent, commercial by-owner, ...).
  return formatFacet(parsed) === facet ? parsed : null;
}

// -- what a landing searches for ------------------------------------------------

/** Property types each group covers. "properties" is every residential type. */
export const GROUP_PROPERTY_TYPES: Readonly<Record<FacetGroup, readonly PropertyType[]>> = {
  flats: ["APARTMENT", "PENTHOUSE", "STUDIO"],
  "independent-houses": ["INDEPENDENT_HOUSE"],
  villas: ["VILLA"],
  "studio-apartments": ["STUDIO"],
  plots: ["PLOT"],
  "office-spaces": ["OFFICE"],
  shops: ["SHOP"],
  properties: ["APARTMENT", "PENTHOUSE", "STUDIO", "INDEPENDENT_HOUSE", "VILLA", "PLOT"],
};

/** "4 BHK" on a landing means 4 or more; the search API takes a list. */
export const FOUR_PLUS_BEDROOMS: readonly number[] = [4, 5, 6, 7, 8, 9, 10];

/** Bedroom values a landing's BHK stands for. */
export function bedroomsFor(bhk: FacetBhk | null | undefined): number[] | undefined {
  if (bhk == null) return undefined;
  return bhk === 4 ? [...FOUR_PLUS_BEDROOMS] : [bhk];
}

/** The BHK a listing's bedroom count belongs to on landings (null: none). */
export function bhkFor(bedrooms: number | null | undefined): FacetBhk | null {
  if (bedrooms == null || !Number.isInteger(bedrooms) || bedrooms < 1) return null;
  return (bedrooms >= 4 ? 4 : bedrooms) as FacetBhk;
}

/** Every landing group a listing of this type appears on, for the given listing type. */
export function groupsForPropertyType(propertyType: PropertyType, listingType: ListingType): FacetGroup[] {
  return FACET_GROUPS.filter(
    (group) =>
      GROUP_PROPERTY_TYPES[group].includes(propertyType) &&
      !(listingType === "RENT" && BUY_ONLY_GROUPS.includes(group)),
  );
}

/**
 * The organic search a landing shows. `localitySlug` is the global locality key
 * from `/places/resolve` ("bengaluru-koramangala"), not the URL slug.
 */
export function landingSearchCriteria(
  criteria: LandingCriteria,
  place: { citySlug: string; localitySlug?: string | null },
): SearchCriteria {
  const search: SearchCriteria = {
    city: place.citySlug,
    listingType: criteria.listingType,
    propertyTypes: [...GROUP_PROPERTY_TYPES[criteria.group]],
  };
  if (place.localitySlug) search.localitySlugs = [place.localitySlug];
  const bedrooms = bedroomsFor(criteria.bedrooms ?? null);
  if (bedrooms) search.bedrooms = bedrooms;
  if (criteria.byOwner) search.sellerType = "OWNER";
  return search;
}

// -- words ----------------------------------------------------------------------

const GROUP_LABELS: Readonly<Record<FacetGroup, string>> = {
  flats: "Flats",
  "independent-houses": "Independent Houses",
  villas: "Villas",
  "studio-apartments": "Studio Apartments",
  plots: "Plots",
  "office-spaces": "Office Spaces",
  shops: "Shops",
  properties: "Properties",
};

/** "2 BHK Flats", "4+ BHK Villas", "Office Spaces": the subject of a landing's H1 and title. */
export function facetSubject(criteria: Pick<LandingCriteria, "group" | "bedrooms">): string {
  const group = GROUP_LABELS[criteria.group];
  if (criteria.bedrooms == null) return group;
  return `${criteria.bedrooms === 4 ? "4+" : criteria.bedrooms} BHK ${group}`;
}

/** "for Rent" / "for Sale". */
export function facetPurpose(listingType: ListingType): string {
  return listingType === "RENT" ? "for Rent" : "for Sale";
}
