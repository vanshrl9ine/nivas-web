import type { ListingType } from "@/lib/api/types";

/**
 * The facet grammar of the clean landing URLs (backlog §3.19; DEC-10 as amended
 * by DEC-14). One table, one module: landings link to each other only through it.
 *
 *   facet := [bhk "-bhk-"] group "-in-" place ["-by-owner"]
 *   place := citySlug | localityUrlSlug "-" citySlug
 *
 * This file formats facets. Parsing (with the longest-city-suffix match) lands
 * with FE1-01.
 */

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
  return Boolean(criteria.citySlug);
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
  return parts.join("-").toLowerCase();
}
