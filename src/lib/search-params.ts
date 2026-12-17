import type {
  Amenity,
  Furnishing,
  ListingType,
  PropertyType,
  SearchCriteria,
  SellerType,
  SortOption,
} from "@/lib/api/types";
import {
  AMENITIES,
  FURNISHINGS,
  LISTING_TYPES,
  PROPERTY_TYPES,
  SELLER_TYPES,
  SORT_OPTIONS,
} from "@/lib/api/types";

/**
 * Search criteria live in the URL, not in component state.
 *
 * That is the whole reason this module exists: a search someone can copy, paste,
 * bookmark and share is a different product from one that resets on reload. It
 * also means the browser back button steps through refinements, which is what
 * users expect from a filter panel.
 */

function one(params: URLSearchParams, key: string): string | undefined {
  const value = params.get(key);
  return value === null || value === "" ? undefined : value;
}

function num(params: URLSearchParams, key: string): number | undefined {
  const raw = one(params, key);
  if (raw === undefined) return undefined;
  const parsed = Number(raw);
  // A hand-edited URL is untrusted input; a bad number is dropped rather than
  // sent on to the API as NaN.
  return Number.isFinite(parsed) ? parsed : undefined;
}

/** Keeps only values the API actually accepts, so a tampered URL cannot 400. */
function enums<T extends string>(
  params: URLSearchParams,
  key: string,
  allowed: readonly T[],
): T[] | undefined {
  const values = params.getAll(key).filter((value): value is T => (allowed as readonly string[]).includes(value));
  return values.length > 0 ? values : undefined;
}

function singleEnum<T extends string>(
  params: URLSearchParams,
  key: string,
  allowed: readonly T[],
): T | undefined {
  const value = one(params, key);
  return value !== undefined && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : undefined;
}

/** The most vertices a map-drawn area may have (§3.4, F-37). */
export const MAX_POLYGON_VERTICES = 20;

/**
 * A polygon as the API takes it, `lat,lon;lat,lon;…`, normalised; or undefined
 * when it is not 3 to 20 valid coordinates (a tampered URL must not 400).
 */
export function parsePolygon(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const vertices = raw.split(";").filter(Boolean);
  if (vertices.length < 3 || vertices.length > MAX_POLYGON_VERTICES) return undefined;
  const points: string[] = [];
  for (const vertex of vertices) {
    const parts = vertex.split(",");
    if (parts.length !== 2 || parts.some((part) => part.trim() === "")) return undefined;
    const [lat, lon] = parts.map(Number);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return undefined;
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return undefined;
    points.push(`${lat},${lon}`);
  }
  return points.join(";");
}

export function criteriaFromSearchParams(params: URLSearchParams): SearchCriteria {
  const bedrooms = params
    .getAll("bedrooms")
    .map(Number)
    .filter((value) => Number.isInteger(value) && value >= 0 && value <= 20);

  const localitySlugs = params.getAll("localitySlugs").filter(Boolean);

  return {
    q: one(params, "q"),
    city: one(params, "city"),
    localitySlugs: localitySlugs.length > 0 ? localitySlugs : undefined,
    listingType: singleEnum<ListingType>(params, "listingType", LISTING_TYPES),
    propertyTypes: enums<PropertyType>(params, "propertyTypes", PROPERTY_TYPES),
    sellerType: singleEnum<SellerType>(params, "sellerType", SELLER_TYPES),
    minPrice: num(params, "minPrice"),
    maxPrice: num(params, "maxPrice"),
    bedrooms: bedrooms.length > 0 ? bedrooms : undefined,
    minAreaSqft: num(params, "minAreaSqft"),
    maxAreaSqft: num(params, "maxAreaSqft"),
    furnishing: enums<Furnishing>(params, "furnishing", FURNISHINGS),
    amenities: enums<Amenity>(params, "amenities", AMENITIES),
    lat: num(params, "lat"),
    lon: num(params, "lon"),
    radiusKm: num(params, "radiusKm"),
    polygon: parsePolygon(one(params, "polygon")),
    sort: singleEnum<SortOption>(params, "sort", SORT_OPTIONS),
    page: num(params, "page"),
    size: num(params, "size"),
  };
}

/**
 * Serialises criteria back to a query string.
 *
 * Keys are emitted in a fixed order so that two identical searches produce
 * byte-identical URLs — otherwise the same search looks different in history,
 * and any future response caching keyed on the URL would miss.
 */
const KEY_ORDER: (keyof SearchCriteria)[] = [
  "q",
  "city",
  "localitySlugs",
  "listingType",
  "propertyTypes",
  "sellerType",
  "minPrice",
  "maxPrice",
  "bedrooms",
  "minAreaSqft",
  "maxAreaSqft",
  "furnishing",
  "amenities",
  "lat",
  "lon",
  "radiusKm",
  "polygon",
  "sort",
  "page",
  "size",
];

export function criteriaToSearchParams(criteria: SearchCriteria): URLSearchParams {
  const params = new URLSearchParams();

  for (const key of KEY_ORDER) {
    const value = criteria[key];
    if (value === undefined || value === null || value === "" || value === false) continue;

    if (Array.isArray(value)) {
      if (value.length === 0) continue;
      // Repeat the key per value — that is what Spring binds a List<T> from.
      value.forEach((item) => params.append(key, String(item)));
    } else {
      params.set(key, String(value));
    }
  }

  return params;
}

/** True when nothing but paging and sorting is set. */
export function hasActiveFilters(criteria: SearchCriteria): boolean {
  return KEY_ORDER.some((key) => {
    if (key === "page" || key === "size" || key === "sort") return false;
    const value = criteria[key];
    return Array.isArray(value) ? value.length > 0 : value !== undefined && value !== "";
  });
}

export function countActiveFilters(criteria: SearchCriteria): number {
  let count = 0;
  for (const key of KEY_ORDER) {
    if (key === "page" || key === "size" || key === "sort" || key === "q") continue;
    const value = criteria[key];
    if (Array.isArray(value)) count += value.length;
    else if (value !== undefined && value !== "" && value !== false) count += 1;
  }
  return count;
}

export const SORT_LABELS: Record<SortOption, string> = {
  RELEVANCE: "Most relevant",
  NEWEST: "Newest first",
  PRICE_ASC: "Price: low to high",
  PRICE_DESC: "Price: high to low",
  AREA_DESC: "Largest first",
  DISTANCE: "Nearest first",
};

/**
 * The city as the reference data spells it. A hand-typed or older link says
 * `city=pune` while the city list says "Pune"; matching case-insensitively
 * keeps the filter showing one Pune, selected, rather than two.
 */
export function canonicalCity(cities: readonly string[], city: string | undefined): string | undefined {
  if (city === undefined) return undefined;
  return cities.find((entry) => entry.toLowerCase() === city.toLowerCase()) ?? city;
}

/**
 * A typed budget or area bound: digits only (commas and spaces are ignored),
 * empty for "no bound". Anything else is no bound rather than NaN in the URL.
 */
export function parseBound(text: string): number | undefined {
  const digits = text.replace(/[\s,]/g, "");
  if (digits === "" || !/^\d+$/.test(digits)) return undefined;
  return Number(digits);
}

/** "2 BHK", "Studio or 1 BHK", "4+ BHK": the bedroom part of a summary. */
function bedroomsPhrase(bedrooms: number[] | undefined): string | undefined {
  if (!bedrooms?.length) return undefined;
  const sorted = [...bedrooms].sort((a, b) => a - b);
  const names = sorted.map((count) => (count === 0 ? "Studio" : count >= 4 ? "4+" : String(count)));
  const hasBhk = sorted.some((count) => count > 0);
  const joined =
    names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
  return hasBhk ? `${joined} BHK` : joined;
}

/** "bengaluru-koramangala" in Bengaluru -> "Koramangala": a locality slug as a name. */
export function localityNameFromSlug(slug: string, city?: string): string {
  const citySlug = city?.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const own = citySlug && slug.startsWith(`${citySlug}-`) ? slug.slice(citySlug.length + 1) : slug;
  return own
    .split("-")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/**
 * Where a search looks (PM-SEEKER-06): "Koramangala, Bengaluru",
 * "Koramangala or HSR Layout, Bengaluru", "Koramangala and 2 more localities,
 * Bengaluru", or just the city. `localityName` names a slug when the caller
 * knows it; otherwise the slug is read as a name.
 */
export function placePhrase(
  criteria: Pick<SearchCriteria, "city" | "localitySlugs">,
  localityName: (slug: string) => string | undefined = () => undefined,
): string | undefined {
  const city = criteria.city ? capitalise(criteria.city) : undefined;
  const names = (criteria.localitySlugs ?? []).map(
    (slug) => localityName(slug) ?? localityNameFromSlug(slug, criteria.city),
  );
  let localities: string | undefined;
  if (names.length === 1) localities = names[0];
  else if (names.length === 2) localities = `${names[0]} or ${names[1]}`;
  else if (names.length > 2) localities = `${names[0]} and ${names.length - 1} more localities`;
  return [localities, city].filter(Boolean).join(", ") || undefined;
}

/**
 * A plain-English name for a search, e.g. "2 BHK to rent in Koramangala,
 * Bengaluru under ₹45,000". The search page's h1 and the saved-search name.
 */
export function describeSearch(
  criteria: SearchCriteria,
  formatPrice: (value: number) => string,
): string {
  const parts: string[] = [];
  const beds = bedroomsPhrase(criteria.bedrooms);
  const types = criteria.propertyTypes?.length === 1 ? humaniseLower(criteria.propertyTypes[0]) : undefined;

  if (beds) parts.push(types ? `${beds} ${types}` : beds);
  else parts.push(types ? capitalise(`${types}s`) : "Homes");

  if (criteria.listingType) parts.push(criteria.listingType === "RENT" ? "to rent" : "for sale");
  if (criteria.q) parts.push(`matching "${criteria.q}"`);
  const place = placePhrase(criteria);
  if (place) parts.push(`in ${place}`);
  if (criteria.minPrice !== undefined && criteria.maxPrice !== undefined) {
    parts.push(`${formatPrice(criteria.minPrice)}–${formatPrice(criteria.maxPrice)}`);
  } else if (criteria.maxPrice !== undefined) {
    parts.push(`under ${formatPrice(criteria.maxPrice)}`);
  } else if (criteria.minPrice !== undefined) {
    parts.push(`from ${formatPrice(criteria.minPrice)}`);
  }

  return parts.join(" ");
}

/**
 * A one-line summary of a saved search's filters, so the name is not the only
 * clue: "to rent · 2 BHK · Koramangala, Bengaluru · under ₹45,000".
 */
export function criteriaSummary(
  criteria: SearchCriteria,
  formatPrice: (value: number) => string,
): string {
  const parts: string[] = [];
  if (criteria.q) parts.push(`"${criteria.q}"`);
  if (criteria.listingType) parts.push(criteria.listingType === "RENT" ? "to rent" : "to buy");
  if (criteria.bedrooms?.length) parts.push(`${criteria.bedrooms.join("/")} BHK`);
  const place = placePhrase(criteria);
  if (place) parts.push(place);
  if (criteria.maxPrice) parts.push(`under ${formatPrice(criteria.maxPrice)}`);
  if (criteria.amenities?.length) parts.push(`${criteria.amenities.length} amenities`);
  return parts.length > 0 ? parts.join(" · ") : "no filters";
}

function humaniseLower(value: string): string {
  return value.replace(/_/g, " ").toLowerCase();
}

function capitalise(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
