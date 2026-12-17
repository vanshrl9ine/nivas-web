import type { ListingType } from "@/lib/api/types";

import {
  BHK_GROUPS,
  COMMERCIAL_GROUPS,
  FACET_BHKS,
  facetPurpose,
  facetSubject,
  isExpressible,
  type FacetGroup,
  type LandingCriteria,
} from "./facets";
import { DESCRIPTION_LIMIT, joinNames } from "./hub-text";
import { listingPriceText } from "./listing-text";

/**
 * The words and rules of the rent/buy landings and locality hubs (tech-design
 * §3.2, §3.3), from route params, organic counts and place names only. Pure,
 * so the snapshot tests can run them with and without promoted data.
 */

/** Organic cards per landing page. */
export const LANDING_PAGE_SIZE = 20;
/** Deeper pages are a 404: past page 20 the list is a search, not a landing. */
export const MAX_LANDING_PAGES = 20;

/** Query keys that are attribution, not filters: they never make a landing noindex. */
const TRACKING_KEYS = new Set(["gclid", "fbclid", "msclkid", "gbraid", "wbraid"]);

export type SearchParamsRecord = Record<string, string | string[] | undefined>;

/**
 * The 1-based page from `?page=`, or null for a 404: not a plain positive
 * integer, repeated, or past `MAX_LANDING_PAGES`. Absent is page 1 (the proxy
 * 301s an explicit `page=1` to the clean URL).
 */
export function parsePageParam(value: string | string[] | undefined): number | null {
  if (value === undefined) return 1;
  if (Array.isArray(value)) return value.length === 1 ? parsePageParam(value[0]) : null;
  if (!/^[1-9][0-9]{0,2}$/.test(value)) return null;
  const page = Number(value);
  return page <= MAX_LANDING_PAGES ? page : null;
}

/** True when the URL carries a filter or sort (anything but `page` and attribution). */
export function hasFilterParams(searchParams: SearchParamsRecord): boolean {
  return Object.entries(searchParams).some(
    ([key, value]) =>
      value !== undefined && key !== "page" && !key.startsWith("utm_") && !TRACKING_KEYS.has(key.toLowerCase()),
  );
}

/** Pages a landing may show: the API's page count, capped. */
export function landingPageCount(totalElements: number, pageSize = LANDING_PAGE_SIZE): number {
  if (!Number.isFinite(totalElements) || totalElements <= 0) return 1;
  return Math.min(Math.ceil(totalElements / pageSize), MAX_LANDING_PAGES);
}

/** "Koramangala, Bengaluru" or "Bengaluru". */
export function placeLabel(cityName: string, localityName?: string | null): string {
  return localityName ? `${localityName}, ${cityName}` : cityName;
}

function subjectFor(criteria: Pick<LandingCriteria, "group" | "bedrooms">): string {
  return criteria.group === "properties" && criteria.bedrooms == null ? "Properties" : facetSubject(criteria);
}

/** Lower-case the words of a subject but keep "BHK": "2 BHK flats". */
function inSentence(subject: string): string {
  return subject
    .split(" ")
    .map((word) => (word === "BHK" ? word : word.toLowerCase()))
    .join(" ");
}

function byOwnerSuffix(criteria: Pick<LandingCriteria, "byOwner">): string {
  return criteria.byOwner ? " by Owner" : "";
}

/** "2 BHK Flats for Rent in Koramangala, Bengaluru" (+ " – Page 2"); the template adds "| Nivas". */
export function landingTitle(criteria: LandingCriteria, place: string, page = 1): string {
  const base = `${subjectFor(criteria)} ${facetPurpose(criteria.listingType)} in ${place}${byOwnerSuffix(criteria)}`;
  return page >= 2 ? `${base} – Page ${page}` : base;
}

/** The H1: the title without the page suffix. */
export function landingHeading(criteria: LandingCriteria, place: string): string {
  return landingTitle(criteria, place, 1);
}

function clip(text: string, limit = DESCRIPTION_LIMIT): string {
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 0)).replace(/[\s,.;:]+$/, "")}…`;
}

const purposeWord = (listingType: ListingType) => (listingType === "RENT" ? "for rent" : "for sale");

/**
 * DEC-77: "{n} 2 BHK flats for rent in {place} from ₹{min}/month. Listings from
 * owners and agents.[ Page {N} of {M}.]" ("1 listing of … " when n = 1). Over
 * 155 characters, whole parts go in this order: the "Listings from…" sentence,
 * then the price clause, and only then is the first sentence word-clipped. The
 * page suffix always stays, so paginated pages never share a description. No
 * "verified": DEC-05 withdrew the claim (wave-1 review W1-FE1-4).
 */
export function landingDescription(
  criteria: LandingCriteria,
  place: string,
  count: number,
  minPrice: number | null,
  page = 1,
  pageCount = 1,
): string {
  const subject = inSentence(subjectFor(criteria));
  const purpose = purposeWord(criteria.listingType);
  const sellers = criteria.byOwner ? "owners, no brokerage" : "owners and agents";
  if (count <= 0) {
    return clip(`No ${subject} ${purpose} in ${place} right now. See nearby areas, or save a search to hear about new listings.`);
  }
  const lead = count === 1 ? `1 listing of ${subject}` : `${count.toLocaleString("en-IN")} ${subject}`;
  const from = minPrice != null && minPrice > 0 ? ` from ${listingPriceText(minPrice, criteria.listingType)}` : "";
  const suffix = page >= 2 ? ` Page ${page} of ${Math.max(pageCount, page)}.` : "";
  const sellersSentence = ` Listings from ${sellers}.`;
  const candidates = [
    `${lead} ${purpose} in ${place}${from}.${sellersSentence}${suffix}`,
    `${lead} ${purpose} in ${place}${from}.${suffix}`,
    `${lead} ${purpose} in ${place}.${suffix}`,
  ];
  const fits = candidates.find((text) => text.length <= DESCRIPTION_LIMIT);
  if (fits) return fits;
  return `${clip(`${lead} ${purpose} in ${place}.`, DESCRIPTION_LIMIT - suffix.length)}${suffix}`;
}

/** The data-driven intro above the cards: count, price range and where most listings are. */
export function landingIntro(input: {
  criteria: LandingCriteria;
  place: string;
  count: number;
  minPrice: number | null;
  maxPrice: number | null;
  medianPrice: number | null;
  topLocalities: readonly string[];
}): string {
  const { criteria, place, count } = input;
  const subject = inSentence(subjectFor(criteria));
  if (count <= 0) return `There are no ${subject} ${purposeWord(criteria.listingType)} in ${place} right now.`;
  const sentences = [
    `${count.toLocaleString("en-IN")} ${count === 1 ? "listing" : "listings"} of ${subject} ${purposeWord(criteria.listingType)} in ${place}.`,
  ];
  const price = (value: number) => listingPriceText(value, criteria.listingType);
  if (input.minPrice != null && input.maxPrice != null && input.maxPrice > input.minPrice) {
    sentences.push(
      `Prices range from ${price(input.minPrice)} to ${price(input.maxPrice)}` +
        (input.medianPrice != null ? `, with a median of ${price(input.medianPrice)}.` : "."),
    );
  } else if (input.minPrice != null) {
    sentences.push(`Prices start at ${price(input.minPrice)}.`);
  }
  if (input.topLocalities.length > 0) {
    sentences.push(`Most are in ${joinNames(input.topLocalities.slice(0, 3))}.`);
  }
  return sentences.join(" ");
}

// -- sibling links ----------------------------------------------------------------

/** The other BHK variants of a landing (and the all-BHK one), where the grammar has them. */
export function bhkSiblings(criteria: LandingCriteria): LandingCriteria[] {
  if (!BHK_GROUPS.includes(criteria.group)) return [];
  const variants: (LandingCriteria["bedrooms"])[] = [null, ...FACET_BHKS];
  return variants
    .filter((bedrooms) => bedrooms !== (criteria.bedrooms ?? null))
    .map((bedrooms) => ({ ...criteria, bedrooms }))
    .filter(isExpressible);
}

/** The same landing for the other purpose (rent ↔ buy), or null when it can't exist (plots for rent). */
export function purposeSwitch(criteria: LandingCriteria): LandingCriteria | null {
  const other: LandingCriteria = { ...criteria, listingType: criteria.listingType === "RENT" ? "SALE" : "RENT" };
  return isExpressible(other) ? other : null;
}

/** Groups to offer from a locality hub, per purpose. */
export const HUB_GROUPS: readonly FacetGroup[] = ["properties", "flats", "independent-houses", "villas"];

export function isCommercial(group: FacetGroup): boolean {
  return COMMERCIAL_GROUPS.includes(group);
}

// -- locality hub -------------------------------------------------------------------

export function localityHubTitle(localityName: string, cityName: string): string {
  return `Flats and houses in ${localityName}, ${cityName}`;
}

/** "{n} homes in {Locality}, {City}. Rents from ₹{min}/month, prices from ₹{min}." */
export function localityHubDescription(input: {
  localityName: string;
  cityName: string;
  count: number;
  minRent: number | null;
  minSalePrice: number | null;
}): string {
  const { localityName, cityName, count } = input;
  if (count <= 0) {
    return clip(`No homes are listed in ${localityName}, ${cityName} right now. See homes nearby in ${cityName}.`);
  }
  const parts: string[] = [];
  if (input.minRent != null && input.minRent > 0) parts.push(`rents from ${listingPriceText(input.minRent, "RENT")}`);
  if (input.minSalePrice != null && input.minSalePrice > 0) {
    parts.push(`prices from ${listingPriceText(input.minSalePrice, "SALE")}`);
  }
  const prices = parts.length > 0 ? ` ${parts.join(", ").replace(/^./, (c) => c.toUpperCase())}.` : "";
  return clip(
    `${count.toLocaleString("en-IN")} ${count === 1 ? "home" : "homes"} in ${localityName}, ${cityName}.${prices} From owners and agents.`,
  );
}

/** The locality hub's intro: counts by purpose and the lowest rent and price. */
export function localityHubIntro(input: {
  place: string;
  count: number;
  rentCount: number;
  saleCount: number;
  minRent: number | null;
  minSalePrice: number | null;
}): string {
  if (input.count <= 0) return `No homes are listed in ${input.place} right now.`;
  const n = (value: number) => value.toLocaleString("en-IN");
  const sentences = [
    `${n(input.count)} ${input.count === 1 ? "home" : "homes"} in ${input.place}: ${n(input.rentCount)} for rent and ${n(input.saleCount)} for sale.`,
  ];
  if (input.minRent != null && input.minRent > 0) sentences.push(`Rents start at ${listingPriceText(input.minRent, "RENT")}.`);
  if (input.minSalePrice != null && input.minSalePrice > 0) {
    sentences.push(`Homes for sale start at ${listingPriceText(input.minSalePrice, "SALE")}.`);
  }
  return sentences.join(" ");
}
