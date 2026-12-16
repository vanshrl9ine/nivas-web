/**
 * Where a listing is (F-14): the pure parts of the location picker. The
 * server has the last word (`pincode_city_mismatch`); these let the form say
 * so before the seller saves.
 */
import type { LocationMethod } from "@/lib/analytics/events";
import type { LocalityResponse, LocalitySuggestion, PlaceCity } from "@/lib/api/types";

/** The cities the form offers, whether or not the places registry answered. */
export interface CityOption {
  slug: string;
  name: string;
  state: string;
  /** Empty: no pincode check for this city. */
  pincodePrefixes: string[];
}

export function cityOptions(places: readonly PlaceCity[]): CityOption[] {
  return places
    .filter((city) => city.active !== false)
    .map(({ slug, name, state, pincodePrefixes }) => ({
      slug,
      name,
      state,
      pincodePrefixes: pincodePrefixes ?? [],
    }));
}

/** The older `/localities/cities` names, when `/places/cities` is not there. */
export function cityOptionsFromNames(names: readonly string[]): CityOption[] {
  return names.map((name) => ({
    slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    name,
    state: "",
    pincodePrefixes: [],
  }));
}

/** The form keeps the city's name ("Bengaluru"); match it loosely. */
export function findCity(cities: readonly CityOption[], name: string): CityOption | undefined {
  const wanted = name.trim().toLowerCase();
  return cities.find(
    (city) => city.name.toLowerCase() === wanted || city.slug.toLowerCase() === wanted,
  );
}

const PINCODE = /^[1-9][0-9]{5}$/;

/**
 * Why a pincode will be refused, or null. Blank is fine (the field is
 * optional); a city without prefixes is not checked.
 */
export function pincodeProblem(
  pincode: string | null | undefined,
  city?: CityOption,
): string | null {
  const value = (pincode ?? "").trim();
  if (!value) return null;
  if (!PINCODE.test(value)) return "Enter a 6-digit pincode.";
  if (!city || city.pincodePrefixes.length === 0) return null;
  return city.pincodePrefixes.some((prefix) => value.startsWith(prefix))
    ? null
    : `This pincode isn't in ${city.name}`;
}

/**
 * The loaded locality a suggestion stands for: the suggestion has no id, so
 * it is matched on its slug, then on its name.
 */
export function localityForSuggestion(
  localities: readonly LocalityResponse[],
  suggestion: Pick<LocalitySuggestion, "slug" | "name">,
): LocalityResponse | undefined {
  return (
    localities.find((locality) => locality.slug === suggestion.slug) ??
    localities.find((locality) => locality.name.toLowerCase() === suggestion.name.toLowerCase())
  );
}

/** Typed text against the loaded list, for when `/localities/suggest` fails. */
export function filterLocalities(
  localities: readonly LocalityResponse[],
  query: string,
  limit = 10,
): LocalitySuggestion[] {
  const wanted = query.trim().toLowerCase();
  return localities
    .filter((locality) => !wanted || locality.name.toLowerCase().includes(wanted))
    .slice(0, limit)
    .map((locality) => ({
      slug: locality.slug,
      urlSlug: locality.urlSlug ?? locality.slug,
      name: locality.name,
      latitude: locality.latitude,
      longitude: locality.longitude,
    }));
}

/**
 * How the coordinates were set, for `post_listing_submitted`: typed under
 * Advanced beats a moved pin, which beats the locality's centre.
 */
export function locationMethod(touched: { manual: boolean; pin: boolean }): LocationMethod {
  if (touched.manual) return "manual_coordinates";
  if (touched.pin) return "map_pin";
  return "locality_centroid";
}

/** A map pin is offered only with a tile server configured (no third-party request otherwise). */
export function mapTilesConfigured(url = process.env.NEXT_PUBLIC_MAP_TILES_URL): boolean {
  return Boolean(url && url.trim());
}
