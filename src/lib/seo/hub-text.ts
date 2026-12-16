import type { ListingType } from "@/lib/api/types";

import { facetPurpose, facetSubject, type LandingCriteria } from "./facets";

/**
 * Titles, descriptions and link labels of the hubs (tech-design §3.2), from
 * counts and place names only: never seller free text, never promoted data.
 */

export const DESCRIPTION_LIMIT = 155;

/** "Andheri West, Bandra West and Powai". */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

function clip(text: string, limit = DESCRIPTION_LIMIT): string {
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 0)).replace(/[\s,.;:]+$/, "")}…`;
}

const homes = (n: number) => `${n.toLocaleString("en-IN")} ${n === 1 ? "home" : "homes"}`;

export function cityHubTitle(cityName: string): string {
  return `Property in ${cityName}: flats and houses for rent and sale`;
}

/** "{n} homes for rent and sale in {City}. Browse {top 3 localities} and more, from owners and agents." */
export function cityHubDescription(cityName: string, activeCount: number, topLocalities: readonly string[]): string {
  if (activeCount <= 0) {
    return clip(`No homes are listed in ${cityName} yet. Post your property free, or save a search to hear about new homes.`);
  }
  const browse = topLocalities.length > 0 ? ` Browse ${joinNames(topLocalities.slice(0, 3))} and more,` : " Browse homes";
  const full = `${homes(activeCount)} for rent and sale in ${cityName}.${browse} from owners and agents.`;
  if (full.length <= DESCRIPTION_LIMIT) return full;
  return clip(`${homes(activeCount)} for rent and sale in ${cityName}, from owners and agents.`);
}

/** "2 BHK Flats for Rent in Bengaluru": the text of a link to a landing. */
export function landingLinkLabel(
  criteria: Pick<LandingCriteria, "group" | "bedrooms"> & { listingType: ListingType },
  placeName: string,
): string {
  const subject = criteria.group === "properties" && criteria.bedrooms == null ? "Property" : facetSubject(criteria);
  return `${subject} ${facetPurpose(criteria.listingType)} in ${placeName}`;
}
