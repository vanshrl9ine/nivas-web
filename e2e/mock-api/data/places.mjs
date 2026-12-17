// The place registry the mock serves (backlog §3.1). Cities are keyed by slug;
// a locality's global slug is `{citySlug}-{urlSlug}`.
import { uuidFrom } from "../lib/util.mjs";

export const PLACES_VERSION = 12;

/**
 * `active: true` cities are the registry. Jaipur is active with no listings
 * (F-22 "not in Jaipur yet"); Kochi is in the table but inactive, so it
 * resolves to 404 like an unknown city.
 */
export const CITIES = [
  { slug: "bengaluru", name: "Bengaluru", state: "Karnataka", latitude: 12.97, longitude: 77.59, active: true, pincodePrefixes: ["560", "561", "562"] },
  { slug: "chennai", name: "Chennai", state: "Tamil Nadu", latitude: 13.08, longitude: 80.27, active: true, pincodePrefixes: ["600", "601", "603"] },
  { slug: "delhi", name: "Delhi", state: "Delhi", latitude: 28.61, longitude: 77.21, active: true, pincodePrefixes: ["110"] },
  { slug: "gurugram", name: "Gurugram", state: "Haryana", latitude: 28.46, longitude: 77.03, active: true, pincodePrefixes: ["122"] },
  { slug: "hyderabad", name: "Hyderabad", state: "Telangana", latitude: 17.39, longitude: 78.49, active: true, pincodePrefixes: ["500", "501", "502"] },
  { slug: "jaipur", name: "Jaipur", state: "Rajasthan", latitude: 26.91, longitude: 75.79, active: true, pincodePrefixes: ["302", "303"] },
  { slug: "kochi", name: "Kochi", state: "Kerala", latitude: 9.93, longitude: 76.27, active: false, pincodePrefixes: ["682"] },
  { slug: "mumbai", name: "Mumbai", state: "Maharashtra", latitude: 19.08, longitude: 72.88, active: true, pincodePrefixes: ["400", "401"] },
  { slug: "noida", name: "Noida", state: "Uttar Pradesh", latitude: 28.54, longitude: 77.39, active: true, pincodePrefixes: ["201"] },
  { slug: "pune", name: "Pune", state: "Maharashtra", latitude: 18.52, longitude: 73.86, active: true, pincodePrefixes: ["411", "412"] },
];

/** City aliases seeded by BE1-01; resolve answers MOVED for these. */
export const CITY_ALIASES = {
  bangalore: "bengaluru",
  gurgaon: "gurugram",
  bombay: "mumbai",
  madras: "chennai",
  "new-delhi": "delhi",
};

const L = (citySlug, urlSlug, name, latitude, longitude, pincode) => ({
  id: uuidFrom(`locality:${citySlug}-${urlSlug}`),
  slug: `${citySlug}-${urlSlug}`,
  urlSlug,
  name,
  citySlug,
  latitude,
  longitude,
  pincode,
});

export const LOCALITIES = [
  L("bengaluru", "koramangala", "Koramangala", 12.935, 77.625, "560034"),
  L("bengaluru", "hsr-layout", "HSR Layout", 12.912, 77.647, "560102"),
  L("bengaluru", "hebbal", "Hebbal", 13.036, 77.597, "560024"),
  L("bengaluru", "whitefield", "Whitefield", 12.97, 77.75, "560066"),
  L("bengaluru", "indiranagar", "Indiranagar", 12.978, 77.641, "560038"),
  L("bengaluru", "electronic-city", "Electronic City", 12.845, 77.66, "560100"),
  L("mumbai", "bandra-west", "Bandra West", 19.06, 72.836, "400050"),
  L("mumbai", "andheri-west", "Andheri West", 19.136, 72.827, "400053"),
  L("mumbai", "powai", "Powai", 19.118, 72.906, "400076"),
  L("pune", "baner", "Baner", 18.559, 73.786, "411045"),
  L("pune", "kothrud", "Kothrud", 18.507, 73.807, "411038"),
  L("hyderabad", "gachibowli", "Gachibowli", 17.44, 78.348, "500032"),
  L("hyderabad", "madhapur", "Madhapur", 17.448, 78.391, "500081"),
  L("hyderabad", "kondapur", "Kondapur", 17.469, 78.357, "500084"),
  L("chennai", "adyar", "Adyar", 13.006, 80.257, "600020"),
  L("delhi", "hauz-khas", "Hauz Khas", 28.549, 77.2, "110016"),
  L("gurugram", "dlf-phase-3", "DLF Phase 3", 28.494, 77.094, "122002"),
  L("noida", "sector-62", "Sector 62", 28.627, 77.373, "201309"),
  L("jaipur", "malviya-nagar", "Malviya Nagar", 26.853, 75.815, "302017"),
];

/** Renamed locality URL slugs: `{citySlug}/{oldUrlSlug}` -> new urlSlug (MOVED). */
export const LOCALITY_MOVES = {
  "bengaluru/koramangala-6th-block": "koramangala",
  "mumbai/bandra": "bandra-west",
};

export function cityBySlug(slug) {
  return CITIES.find((c) => c.slug === slug) ?? null;
}

/** Finds a city by slug, name or alias, case-insensitively. Returns `{city, alias}`. */
export function findCity(input, { includeInactive = false } = {}) {
  if (!input) return null;
  const key = String(input).trim().toLowerCase();
  const direct = CITIES.find((c) => c.slug === key || c.name.toLowerCase() === key);
  if (direct) return direct.active || includeInactive ? { city: direct, alias: direct.slug !== key } : null;
  const aliased = CITY_ALIASES[key];
  if (aliased) return { city: cityBySlug(aliased), alias: true };
  return null;
}

export function localityBySlug(slug) {
  return LOCALITIES.find((l) => l.slug === slug) ?? null;
}

export function localityByUrlSlug(citySlug, urlSlug) {
  return LOCALITIES.find((l) => l.citySlug === citySlug && l.urlSlug === urlSlug) ?? null;
}

export function localitiesIn(citySlug) {
  return LOCALITIES.filter((l) => l.citySlug === citySlug);
}
