// The organic search the mock answers with: one criteria parser and one
// matcher, shared by /search, /search/promoted (PL-1..3: same query plus the
// live placement filter), /search/relaxations, /search/map and the stats.
import { findCity, localityBySlug } from "../data/places.mjs";
import { problem } from "./http.mjs";
import { isLive, sellerOf } from "./project.mjs";

const LIST = (query, key) =>
  query
    .getAll(key)
    .flatMap((v) => v.split(","))
    .map((v) => v.trim())
    .filter(Boolean);

const NUM = (query, key) => {
  const v = query.get(key);
  if (v === null || v === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
};

const LISTING_TYPES = new Set(["RENT", "SALE"]);
const FURNISHINGS = new Set(["UNFURNISHED", "SEMI_FURNISHED", "FULLY_FURNISHED"]);
const SORTS = new Set(["RELEVANCE", "PRICE_ASC", "PRICE_DESC", "AREA_DESC", "NEWEST", "DISTANCE"]);

/** Parses /search parameters. Returns `{criteria}` or `{error}` (a problem response). */
export function parseCriteria(query) {
  // W3-QA1-BE2-1 (be2 394704e, DEC-108 c): a 400 about one parameter names it in errors[{field, code, message}].
  const bad = (detail, field) => ({
    error: problem(400, "invalid_parameter", detail, field ? { errors: [{ field, code: "invalid_parameter", message: detail }] } : {}),
  });
  const c = {};
  const city = query.get("city") ?? query.get("citySlug");
  if (city) {
    const found = findCity(city);
    c.citySlug = found ? found.city.slug : `__unknown__:${city}`;
  }
  c.localitySlugs = LIST(query, "localitySlugs").map((s) => s.toLowerCase());
  const lt = query.get("listingType");
  if (lt) {
    if (!LISTING_TYPES.has(lt)) return bad("listingType must be RENT or SALE", "listingType");
    c.listingType = lt;
  }
  c.propertyTypes = LIST(query, "propertyTypes");
  for (const key of ["minPrice", "maxPrice", "minAreaSqft", "maxAreaSqft"]) {
    const v = NUM(query, key);
    if (Number.isNaN(v) || v < 0) return bad(`${key} must be a non-negative number`, key);
    c[key] = v;
  }
  if (c.minPrice !== undefined && c.maxPrice !== undefined && c.minPrice > c.maxPrice) return bad("minPrice is above maxPrice", "minPrice");
  c.bedrooms = LIST(query, "bedrooms").map(Number);
  if (c.bedrooms.some((b) => !Number.isInteger(b) || b < 0)) return bad("bedrooms must be non-negative integers", "bedrooms");
  const sellerType = query.get("sellerType");
  if (sellerType) {
    if (!["OWNER", "AGENT"].includes(sellerType)) return bad("sellerType must be OWNER or AGENT", "sellerType");
    c.sellerType = sellerType;
  }
  c.furnishing = LIST(query, "furnishing");
  // A value the Furnishing enum does not have is a binding failure on the backend: 400 on `furnishing`.
  const furnishing = c.furnishing.find((f) => !FURNISHINGS.has(f));
  if (furnishing) return bad(`furnishing: ${furnishing} is not one of UNFURNISHED, SEMI_FURNISHED, FULLY_FURNISHED`, "furnishing");
  c.amenities = LIST(query, "amenities");
  c.verifiedOnly = query.get("verifiedOnly") === "true";
  c.q = (query.get("q") ?? "").trim().toLowerCase();
  const polygon = query.get("polygon");
  if (polygon) {
    const points = polygon.split(";").map((p) => p.split(",").map(Number));
    if (points.length < 3 || points.length > 20 || points.some((p) => p.length !== 2 || p.some((n) => !Number.isFinite(n)))) {
      return bad("polygon needs 3 to 20 lat,lon vertices", "polygon");
    }
    c.polygon = points;
  }
  const sort = query.get("sort");
  if (sort && !SORTS.has(sort.split(",")[0])) return bad("unknown sort", "sort");
  c.sort = sort ? sort.split(",")[0] : "RELEVANCE";
  const pageIndex = NUM(query, "page");
  const size = NUM(query, "size");
  if (Number.isNaN(pageIndex) || (pageIndex ?? 0) < 0 || Number.isNaN(size) || (size ?? 0) < 0 || (size ?? 0) > 100) {
    return bad("page and size must be in range");
  }
  c.page = pageIndex ?? 0;
  c.size = size ?? 20;
  if ((c.page + 1) * c.size > 10000) return { error: problem(400, "result_window_exceeded", "Results past 10,000 are not available") };
  return { criteria: c };
}

function insidePolygon(lat, lon, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const [yi, xi] = polygon[i];
    const [yj, xj] = polygon[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Does an ACTIVE listing match the criteria? `skip` names filters to ignore (relaxations). */
export function matches(state, listing, c, skip = new Set()) {
  if (!isLive(listing)) return false;
  if (c.citySlug && listing.citySlug !== c.citySlug) return false;
  if (!skip.has("localitySlugs") && c.localitySlugs?.length && !c.localitySlugs.includes(listing.localitySlug)) return false;
  if (c.listingType && listing.listingType !== c.listingType) return false;
  if (!skip.has("propertyTypes") && c.propertyTypes?.length && !c.propertyTypes.includes(listing.propertyType)) return false;
  if (!skip.has("minPrice") && c.minPrice !== undefined && listing.price < c.minPrice) return false;
  if (!skip.has("maxPrice") && c.maxPrice !== undefined && listing.price > c.maxPrice) return false;
  if (c.minAreaSqft !== undefined && (listing.carpetAreaSqft ?? 0) < c.minAreaSqft) return false;
  if (c.maxAreaSqft !== undefined && (listing.carpetAreaSqft ?? Infinity) > c.maxAreaSqft) return false;
  if (!skip.has("bedrooms") && c.bedrooms?.length) {
    // 4 means "4 or more" (PropertyQueryBuilder.BEDROOM_CAP).
    const b = listing.bedrooms ?? -1;
    if (!c.bedrooms.some((want) => (want >= 4 ? b >= 4 : b === want))) return false;
  }
  if (!skip.has("sellerType") && c.sellerType && sellerOf(state, listing).type !== c.sellerType) return false;
  if (!skip.has("furnishing") && c.furnishing?.length && !c.furnishing.includes(listing.furnishing)) return false;
  if (!skip.has("amenities") && c.amenities?.length && !c.amenities.every((a) => listing.amenities.includes(a))) return false;
  if (c.verifiedOnly) return false; // nothing is "verified" after DEC-05
  if (c.q) {
    const text = `${listing.title} ${listing.description} ${localityBySlug(listing.localitySlug)?.name ?? ""} ${listing.citySlug}`.toLowerCase();
    if (!c.q.split(/\s+/).every((word) => text.includes(word))) return false;
  }
  if (c.polygon && !insidePolygon(listing.latitude, listing.longitude, c.polygon)) return false;
  return true;
}

/** The deterministic organic order: newest first, the id breaking ties. */
export function sortListings(listings, sort = "RELEVANCE") {
  const byNewest = (a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? "") || a.id.localeCompare(b.id);
  const sorted = [...listings];
  switch (sort) {
    case "PRICE_ASC":
      return sorted.sort((a, b) => a.price - b.price || byNewest(a, b));
    case "PRICE_DESC":
      return sorted.sort((a, b) => b.price - a.price || byNewest(a, b));
    case "AREA_DESC":
      return sorted.sort((a, b) => (b.carpetAreaSqft ?? 0) - (a.carpetAreaSqft ?? 0) || byNewest(a, b));
    default:
      return sorted.sort(byNewest);
  }
}

export function runSearch(state, c, skip) {
  return sortListings(state.listings.filter((l) => matches(state, l, c, skip)), c.sort);
}

const LABELS = { SEMI_FURNISHED: "Semi furnished", UNFURNISHED: "Unfurnished", FULLY_FURNISHED: "Fully furnished" };
const human = (key) => LABELS[key] ?? key.charAt(0) + key.slice(1).toLowerCase().replace(/_/g, " ");

function bucketsOf(values, label = human) {
  const counts = new Map();
  for (const v of values) if (v !== null && v !== undefined) counts.set(String(v), (counts.get(String(v)) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([key, count]) => ({ key, label: label(key), count }));
}

export function median(values) {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

export function facetsAndStats(state, results) {
  const localityCounts = new Map();
  for (const l of results) {
    if (!l.localitySlug) continue;
    localityCounts.set(l.localitySlug, (localityCounts.get(l.localitySlug) ?? 0) + 1);
  }
  const prices = results.map((l) => l.price);
  return {
    facets: {
      propertyType: bucketsOf(results.map((l) => l.propertyType)),
      bedrooms: bucketsOf(results.map((l) => (l.bedrooms == null ? null : Math.min(l.bedrooms, 4))), (k) => k),
      furnishing: bucketsOf(results.map((l) => l.furnishing)),
      localityName: bucketsOf(results.map((l) => localityBySlug(l.localitySlug)?.name ?? null), (k) => k),
      amenities: bucketsOf(results.flatMap((l) => l.amenities)),
      verified: bucketsOf(results.map(() => "false"), (k) => k),
      sellerType: bucketsOf(results.map((l) => sellerOf(state, l).type)),
      localities: [...localityCounts.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([slug, count]) => {
          const locality = localityBySlug(slug);
          return { key: slug, urlSlug: locality.urlSlug, label: locality.name, count };
        }),
    },
    priceStats: prices.length
      ? { min: Math.min(...prices), max: Math.max(...prices), avg: Math.round(prices.reduce((a, b) => a + b, 0) / prices.length), median: median(prices) }
      : { min: null, max: null, avg: null, median: null },
  };
}
