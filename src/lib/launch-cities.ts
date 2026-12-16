import type { PlaceCity } from "@/lib/api/types-seo";

/** A city to link to from error pages, the footer and empty states. */
export interface CityLink {
  slug: string;
  name: string;
}

/**
 * The cities linked when the API can't be asked (client error pages, or the
 * places API is down). Major cities the product launches in; each one is an
 * active city in the registry.
 */
export const TOP_CITIES: readonly CityLink[] = [
  { slug: "bengaluru", name: "Bengaluru" },
  { slug: "mumbai", name: "Mumbai" },
  { slug: "delhi", name: "Delhi" },
  { slug: "pune", name: "Pune" },
  { slug: "hyderabad", name: "Hyderabad" },
  { slug: "chennai", name: "Chennai" },
];

/** The launched city slugs from `NIVAS_LAUNCH_CITIES` (comma-separated), in order. */
export function launchCitySlugs(
  value: string | undefined = process.env.NIVAS_LAUNCH_CITIES,
): string[] {
  return (value ?? "")
    .split(",")
    .map((slug) => slug.trim().toLowerCase())
    .filter((slug) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug));
}

/**
 * The cities to link: the launched ones when `NIVAS_LAUNCH_CITIES` is set (in
 * its order), else every active city, at most `limit`. Falls back to
 * `TOP_CITIES` when the registry is unavailable.
 */
export function pickCityLinks(
  cities: readonly PlaceCity[] | null,
  launched: readonly string[] = launchCitySlugs(),
  limit = 8,
): CityLink[] {
  if (!cities || cities.length === 0) return TOP_CITIES.slice(0, limit);
  const active = cities.filter((city) => city.active !== false);
  const bySlug = new Map(active.map((city) => [city.slug, city]));
  const chosen = launched.length
    ? launched.flatMap((slug) => {
        const city = bySlug.get(slug);
        return city ? [city] : [];
      })
    : active;
  return chosen.slice(0, limit).map((city) => ({ slug: city.slug, name: city.name }));
}

/** "navi-mumbai" -> "Navi Mumbai". */
function nameFromSlug(slug: string): string {
  return slug
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/**
 * The launch cities without asking the API: `NIVAS_LAUNCH_CITIES` when set,
 * else `TOP_CITIES`. For pages that must render with no upstream at all (the
 * 404 is part of every route's tree, so a fetch there would make every static
 * page revalidate on its schedule).
 */
export function launchCityLinks(
  launched: readonly string[] = launchCitySlugs(),
  limit = 8,
): CityLink[] {
  if (launched.length === 0) return TOP_CITIES.slice(0, limit);
  const known = new Map(TOP_CITIES.map((city) => [city.slug, city.name]));
  return launched
    .slice(0, limit)
    .map((slug) => ({ slug, name: known.get(slug) ?? nameFromSlug(slug) }));
}
