/**
 * `filter_applied` params for one change in the search filters (F-36).
 * Values are enums, slugs or numbers, never free text: the keyword box (`q`)
 * and map bounds are not filters here and are never reported.
 */
import type { SearchCriteria } from "@/lib/api/types";

export interface FilterApplied {
  filter_name: string;
  filter_value?: string;
}

const LIST_FILTERS = {
  localitySlugs: "locality",
  bedrooms: "bedrooms",
  propertyTypes: "property_type",
  furnishing: "furnishing",
  amenities: "amenities",
} as const;

const SINGLE_FILTERS = {
  listingType: "listing_type",
  sellerType: "seller_type",
  city: "city",
} as const;

const RANGES = [
  { name: "price", min: "minPrice", max: "maxPrice" },
  { name: "area", min: "minAreaSqft", max: "maxAreaSqft" },
] as const;

/** "any" when a filter is cleared, so a removal is visible in reports too. */
const ANY = "any";

export function filterAppliedEvents(patch: Partial<SearchCriteria>): FilterApplied[] {
  const events: FilterApplied[] = [];
  for (const [key, name] of Object.entries(SINGLE_FILTERS)) {
    if (!(key in patch)) continue;
    const value = patch[key as keyof typeof SINGLE_FILTERS];
    events.push({ filter_name: name, filter_value: value ? String(value).toLowerCase() : ANY });
  }
  for (const [key, name] of Object.entries(LIST_FILTERS)) {
    if (!(key in patch)) continue;
    const values = (patch[key as keyof typeof LIST_FILTERS] ?? []) as readonly (string | number)[];
    events.push({
      filter_name: name,
      filter_value:
        values.length > 0 ? [...values].map(String).sort().join(",").toLowerCase() : ANY,
    });
  }
  for (const range of RANGES) {
    if (!(range.min in patch) && !(range.max in patch)) continue;
    const min = patch[range.min];
    const max = patch[range.max];
    events.push({
      filter_name: range.name,
      filter_value: min === undefined && max === undefined ? ANY : `${min ?? ""}-${max ?? ""}`,
    });
  }
  return events;
}
