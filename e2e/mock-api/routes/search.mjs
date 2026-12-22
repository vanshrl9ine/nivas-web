// §3.4 search, home and trending; §3.10 promoted serving; §3.12 discovery
// (relaxations, stats, nearby localities, map); the search box's suggestions.
import { CITIES, CITY_ALIASES, cityBySlug, findCity, localitiesIn, localityBySlug } from "../data/places.mjs";
import { PRIVATE, PUBLIC, ok, problem } from "../lib/http.mjs";
import { isLive, page, sellerOf, summary } from "../lib/project.mjs";
import { facetsAndStats, matches, median, parseCriteria, runSearch } from "../lib/search.mjs";
import { istDay, signToken } from "../lib/util.mjs";
import { createHash } from "node:crypto";

const SERVABLE = new Set(["SEARCH_TOP", "LOCALITY_TOP", "SEARCH_SIDEBAR", "SIMILAR_RAIL"]);
const KNOWN_SURFACES = new Set([...SERVABLE, "ALERT_EMAIL", "CITY_HOME_HERO", "CITY_HOME_FEATURED", "NATIONAL_HOME_HERO"]);
const GROUPS = { APARTMENT: "FLAT", PENTHOUSE: "FLAT", INDEPENDENT_HOUSE: "HOUSE", VILLA: "HOUSE", STUDIO: "STUDIO", PLOT: "PLOT" };
const TYPE_LABELS = { APARTMENT: "Apartment", INDEPENDENT_HOUSE: "Independent house", VILLA: "Villa", PENTHOUSE: "Penthouse",
  STUDIO: "Studio", PLOT: "Plot", OFFICE: "Office space", SHOP: "Shop" };
const DAY = 24 * 3600;

function shuffle(items, state) {
  const out = [...items];
  if (state.scenarios.shuffle === "off") return out;
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** A served promoted item with its signed impression token (§3.0.3, §3.10). */
export function promotedItem(state, placement, listing, position, channel = "WEB") {
  const ttl = channel === "WEB" ? DAY : 30 * DAY; // DEC-59: WEB 24 h; EMAIL and INAPP 30 d
  return {
    surface: placement.surface,
    position,
    creativeSlot: `${placement.surface.toLowerCase()}_${position}`,
    placementId: placement.placementId,
    impressionToken: signToken("promo", {
      p: placement.placementId, s: placement.surface, l: listing.id, k: placement.scopeKey, n: position, c: channel,
    }, ttl),
    listing: summary(state, listing),
  };
}

const livePlacements = (state, surface, scopeKey) =>
  state.placements.filter((p) => p.status === "LIVE" && p.surface === surface && p.scopeKey === scopeKey);

export function trendingEnough(state, listings, options) {
  return listings.filter((l) => l.viewCount >= options.trendingMinViews).length >= options.trendingMinListings;
}

function homeResponse(state, options, city) {
  const pool = state.listings.filter((l) => isLive(l) && (!city || l.citySlug === city.slug));
  const byNewest = [...pool].sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? "") || a.id.localeCompare(b.id));
  const cards = (list) => list.map((l) => summary(state, l));
  const promotedSection = (id, title, surface, scope, max) => {
    const items = livePlacements(state, surface, scope)
      .map((p) => ({ p, l: state.listingByRef(p.listingRef) }))
      .filter(({ l }) => l && isLive(l))
      .slice(0, max)
      .map(({ p, l }, i) => {
        const item = promotedItem(state, p, l, i + 1);
        return { ...item.listing, promotion: { surface: item.surface, position: item.position, creativeSlot: item.creativeSlot, placementId: item.placementId, impressionToken: item.impressionToken } };
      });
    return items.length ? { id, title, kind: "PROMOTED", listings: items } : null;
  };
  const sections = [];
  const name = city ? city.name : "India";
  const takeover = city ? promotedSection("takeover", `Featured in ${name}`, "CITY_HOME_HERO", city.slug, 1) : null;
  if (takeover) {
    const shown = new Set(takeover.listings.map((l) => l.id));
    sections.push(takeover, { id: "also-here", title: `Also available in ${name}`, kind: "ORGANIC", listings: cards(byNewest.filter((l) => !shown.has(l.id)).slice(0, 4)) });
    return { city: { slug: city.slug, name: city.name }, takeover: true, sections };
  }
  const hero = city ? promotedSection("featured", `Featured in ${name}`, "CITY_HOME_FEATURED", city.slug, 6)
    : promotedSection("hero", "Featured homes", "NATIONAL_HOME_HERO", "", 1);
  if (hero) sections.push(hero);
  if (trendingEnough(state, pool, options)) {
    const trending = [...pool].filter((l) => l.viewCount >= options.trendingMinViews).sort((a, b) => b.viewCount - a.viewCount || a.id.localeCompare(b.id)).slice(0, 8);
    sections.push({ id: "trending", title: `Trending in ${name}`, kind: "ORGANIC", listings: cards(trending) });
  }
  if (byNewest.length) sections.push({ id: "recent", title: `Recently listed in ${name}`, kind: "ORGANIC", listings: cards(byNewest.slice(0, 8)) });
  return { city: city ? { slug: city.slug, name: city.name } : null, takeover: false, sections };
}

const HOME_TURNOVER_MS = 6 * 3600 * 1000;

/**
 * A home page with a strong ETag and Last-Modified (W3-QA1-BE2-3, be2 e5855f5, DEC-108 e): the ETag hashes the
 * content without its impression tokens and turns over every 6 h, so cached tokens are refreshed; `If-None-Match`
 * with it, or else `If-Modified-Since` not before Last-Modified, is 304 with no body and the same Cache-Control.
 */
function homeAnswer(state, body, requestHeaders) {
  const bucket = Math.floor(Date.now() / HOME_TURNOVER_MS);
  const content = JSON.stringify(body, (key, value) => (key === "impressionToken" ? undefined : value));
  const etag = `"home-${createHash("sha256").update(`${bucket}:${content}`).digest("hex").slice(0, 24)}"`;
  const shown = new Set(body.sections.flatMap((section) => section.listings.map((l) => l.id)));
  const changed = state.listings.filter((l) => shown.has(l.id)).map((l) => Date.parse(l.updatedAt ?? l.publishedAt ?? 0) || 0);
  const lastModified = Math.floor(Math.max(bucket * HOME_TURNOVER_MS, ...changed) / 1000) * 1000;
  const headers = { ...PUBLIC(60, ", s-maxage=300"), ETag: etag, "Last-Modified": new Date(lastModified).toUTCString() };
  const since = Date.parse(requestHeaders["if-modified-since"] ?? "");
  if (!requestHeaders["if-none-match"] && Number.isFinite(since) && since >= lastModified) return { status: 304, body: undefined, headers };
  return ok(body, headers);
}

function haversineKm(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * 6371 * Math.asin(Math.sqrt(h)) * 10) / 10;
}

const inr = (n) => `₹${Math.round(n).toLocaleString("en-IN")}`;

export function register(router) {
  router.add("GET", "/api/v1/search", ({ query, state, user }) => {
    const { criteria, error } = parseCriteria(query);
    if (error) return error;
    const results = runSearch(state, criteria);
    const content = results.slice(criteria.page * criteria.size, criteria.page * criteria.size + criteria.size).map((l) => summary(state, l));
    return ok({ results: page(content, criteria.page, criteria.size, results.length), ...facetsAndStats(state, results), tookMillis: 3 },
      user ? PRIVATE : PUBLIC(30));
  }, { group: "search" });

  router.add("GET", "/api/v1/search/suggest", ({ query, state, mode }) => {
    if (mode === "rate-limited") return problem(429, "rate_limited", "Too many suggestions", {}, { "Retry-After": "60" });
    const q = (query.get("q") ?? "").trim().toLowerCase();
    if (q.length < 1 || q.length > 80) return problem(400, "invalid_parameter", "q must be 1 to 80 characters");
    // A city's texts are its own; its places come first, and other cities' fill the room left.
    const scope = query.get("city") ? (findCity(query.get("city"))?.city.slug ?? "") : null;
    const cities = CITIES.filter((c) => c.active);
    const live = state.listings.filter((l) => isLive(l) && cities.some((c) => c.slug === l.citySlug));
    // Any word of a name may start with the text: "layout" finds HSR Layout.
    const starts = (name) => ` ${name.toLowerCase()}`.includes(` ${q}`);
    const place = (type, city, locality) => ({
      type,
      name: locality?.name ?? city.name,
      city: city.name,
      citySlug: city.slug,
      localitySlug: locality?.slug ?? null,
      localityUrlSlug: locality?.urlSlug ?? null,
      listings: live.filter((l) => (locality ? l.localitySlug === locality.slug : l.citySlug === city.slug)).length,
    });
    const known = (city) => [city.name, ...Object.keys(CITY_ALIASES).filter((alias) => CITY_ALIASES[alias] === city.slug)];
    const places = [
      ...cities.flatMap((c) => localitiesIn(c.slug).filter((l) => starts(l.name)).map((l) => place("LOCALITY", c, l))),
      ...cities.filter((c) => known(c).some(starts)).map((c) => place("CITY", c, null)),
    ].sort((a, b) => (b.citySlug === scope) - (a.citySlug === scope)).slice(0, 6);
    const phrases = new Map();
    for (const l of live.filter((l) => scope === null || l.citySlug === scope)) {
      const where = localityBySlug(l.localitySlug)?.name ?? cityBySlug(l.citySlug).name;
      // The bare place name is one of the API's texts too.
      for (const text of [where, l.bedrooms ? `${l.bedrooms} BHK in ${where}` : `${TYPE_LABELS[l.propertyType]} in ${where}`]) {
        if (starts(text) && !phrases.has(text)) phrases.set(text, { text, propertyId: l.id, city: cityBySlug(l.citySlug).name });
      }
    }
    return ok({ suggestions: [...phrases.values()].slice(0, 8), places }, PUBLIC(60));
  }, { group: "suggest" });

  router.add("GET", "/api/v1/search/trending", ({ query, state, options }) => {
    const limit = Math.min(20, Number(query.get("limit") ?? 6) || 6);
    const city = query.get("city") ? findCity(query.get("city"))?.city : null;
    const pool = state.listings.filter((l) => isLive(l) && (!city || l.citySlug === city.slug) && l.viewCount >= options.trendingMinViews);
    if (!trendingEnough(state, pool, options)) return ok([], PUBLIC(60, ", s-maxage=300"));
    return ok(pool.sort((a, b) => b.viewCount - a.viewCount || a.id.localeCompare(b.id)).slice(0, limit).map((l) => summary(state, l)), PUBLIC(60, ", s-maxage=300"));
  }, { group: "trending" });

  router.add("GET", "/api/v1/home", ({ state, options, headers }) => homeAnswer(state, homeResponse(state, options, null), headers), { group: "home" });

  router.add("GET", "/api/v1/home/:city", ({ params, state, options, headers }) => {
    const found = findCity(params.city);
    if (!found) return problem(404, "city_not_found", `No city ${params.city}`);
    return homeAnswer(state, homeResponse(state, options, found.city), headers);
  }, { group: "home" });

  // -- promoted serving (BE2-15) ----------------------------------------------
  router.add("GET", "/api/v1/search/promoted", ({ query, state, mode }) => {
    const surfaces = (query.get("surfaces") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    if (surfaces.length === 0) return problem(400, "invalid_parameter", "surfaces is required");
    const bad = surfaces.find((s) => !SERVABLE.has(s));
    if (bad) return problem(400, "invalid_parameter", KNOWN_SURFACES.has(bad) ? `${bad} is not served here` : `Unknown surface ${bad}`);
    const emptyBody = (context) => ({ context, top: [], sidebar: [], rail: [] });

    if (surfaces.includes("SIMILAR_RAIL")) {
      if (surfaces.length > 1) {
        const detail = "SIMILAR_RAIL cannot be mixed with other surfaces";
        return problem(400, "invalid_parameter", detail, { errors: [{ field: "surfaces", code: "invalid_parameter", message: detail }] });
      }
      const forListing = query.get("forListing");
      if (!forListing) return problem(400, "invalid_parameter", "SIMILAR_RAIL needs forListing");
      const v = state.listingByIdOrRef(forListing);
      const context = v ? { citySlug: v.citySlug, localitySlug: v.localitySlug, listingType: v.listingType } : {};
      if (mode === "empty") return ok(emptyBody(context), PUBLIC(60));
      if (mode === "failopen") return ok(emptyBody(context), PUBLIC(10));
      if (!v || !isLive(v) || v.propertyType === "OFFICE" || v.propertyType === "SHOP" || v.conquestOptOut) return ok(emptyBody(context), PUBLIC(60));
      const group = GROUPS[v.propertyType];
      const rail = shuffle(livePlacements(state, "SIMILAR_RAIL", v.citySlug), state)
        .map((p) => ({ p, l: state.listingByRef(p.listingRef) }))
        .filter(({ l }) => l && isLive(l) && l.id !== v.id && l.ownerKey !== v.ownerKey && l.listingType === v.listingType &&
          GROUPS[l.propertyType] === group &&
          (group === "PLOT" || group === "STUDIO" || Math.abs((l.bedrooms ?? 0) - (v.bedrooms ?? 0)) <= 1) &&
          l.price >= v.price * 0.75 && l.price <= v.price * 1.25)
        .slice(0, 2)
        .map(({ p, l }, i) => promotedItem(state, p, l, i + 1));
      return ok({ context, top: [], sidebar: [], rail }, PUBLIC(60));
    }

    if (!query.get("city")) return problem(400, "invalid_parameter", "city is required for list surfaces");
    const { criteria: c, error } = parseCriteria(query);
    if (error) return error;
    const oneLocality = c.localitySlugs.length === 1 ? c.localitySlugs[0] : null;
    const context = { citySlug: c.citySlug?.startsWith("__unknown__") ? null : c.citySlug, localitySlug: oneLocality, listingType: c.listingType ?? null };
    if (mode === "empty") return ok(emptyBody(context), PUBLIC(60));
    if (mode === "failopen") return ok(emptyBody(context), PUBLIC(10));

    const pick = (surface, scope) =>
      shuffle(livePlacements(state, surface, scope), state)
        .map((p) => ({ p, l: state.listingByRef(p.listingRef) }))
        .filter(({ l }) => l && matches(state, l, c));
    const candidates = [];
    if (surfaces.includes("LOCALITY_TOP") && oneLocality) candidates.push(...pick("LOCALITY_TOP", oneLocality));
    if (surfaces.includes("SEARCH_TOP") && c.listingType) candidates.push(...pick("SEARCH_TOP", c.citySlug));
    const cap = c.listingType ? 3 : 2;
    const seen = new Set();
    const top = [];
    for (const { p, l } of candidates) {
      if (seen.has(l.id) || top.length >= cap) continue;
      seen.add(l.id);
      top.push(promotedItem(state, p, l, top.length + 1));
    }
    const sidebar = surfaces.includes("SEARCH_SIDEBAR")
      ? pick("SEARCH_SIDEBAR", c.citySlug).filter(({ l }) => !seen.has(l.id)).slice(0, 1).map(({ p, l }) => promotedItem(state, p, l, 1))
      : [];
    return ok({ context, top, sidebar, rail: [] }, PUBLIC(60));
  }, { group: "promoted" });

  // -- discovery (BE2-23, BE2-24, BE2-27) --------------------------------------
  router.add("GET", "/api/v1/search/relaxations", ({ query, state }) => {
    const { criteria: c, error } = parseCriteria(query);
    if (error) return error;
    const total = runSearch(state, c).length;
    const count = (skip, override = {}) => runSearch(state, { ...c, ...override }, new Set(skip)).length;
    const removeFilters = [];
    const offer = (param, label, n) => { if (n > total) removeFilters.push({ param, label, count: n }); };
    if (c.bedrooms.length) offer("bedrooms", c.bedrooms.map((b) => (b >= 4 ? "4+ BHK" : `${b} BHK`)).join(", "), count(["bedrooms"]));
    if (c.propertyTypes.length) offer("propertyTypes", c.propertyTypes.map((t) => TYPE_LABELS[t] ?? t).join(", "), count(["propertyTypes"]));
    if (c.furnishing.length) offer("furnishing", "Furnishing", count(["furnishing"]));
    if (c.amenities.length) offer("amenities", "Amenities", count(["amenities"]));
    if (c.sellerType) offer("sellerType", c.sellerType === "OWNER" ? "By owner" : "Agents only", count(["sellerType"]));
    if (c.minPrice !== undefined) offer("minPrice", `Over ${inr(c.minPrice)}`, count(["minPrice"]));
    if (c.maxPrice !== undefined) offer("maxPrice", `Under ${inr(c.maxPrice)}`, count(["maxPrice"]));
    let widenBudget = null;
    if (c.maxPrice !== undefined) {
      const wider = Math.round(c.maxPrice * 1.2);
      const n = count([], { maxPrice: wider });
      if (n > total) widenBudget = { maxPrice: wider, count: n };
    }
    const nearbyLocalities = [];
    if (c.localitySlugs.length === 1 && localityBySlug(c.localitySlugs[0])) {
      const here = localityBySlug(c.localitySlugs[0]);
      for (const other of localitiesIn(here.citySlug).filter((l) => l.slug !== here.slug)) {
        const n = count([], { localitySlugs: [other.slug] });
        if (n > 0) nearbyLocalities.push({ row: { slug: other.slug, urlSlug: other.urlSlug, name: other.name, count: n }, distanceKm: haversineKm(here, other) });
      }
      nearbyLocalities.sort((a, b) => a.distanceKm - b.distanceKm);
    }
    return ok({ total, removeFilters: removeFilters.slice(0, 6), widenBudget,
      nearbyLocalities: nearbyLocalities.slice(0, 6).map((n) => n.row) }, PUBLIC(60));
  }, { group: "relaxations" });

  router.add("GET", "/api/v1/search/stats", ({ query, state }) => {
    const city = cityBySlug((query.get("citySlug") ?? "").toLowerCase());
    if (!city || !city.active) return problem(404, "place_not_found", "No such city");
    const localitySlug = query.get("localitySlug");
    if (localitySlug && localityBySlug(localitySlug)?.citySlug !== city.slug) return problem(404, "place_not_found", "No such locality");
    const pool = state.listings.filter((l) => isLive(l) && l.citySlug === city.slug && (!localitySlug || l.localitySlug === localitySlug));
    const rent = pool.filter((l) => l.listingType === "RENT");
    const sale = pool.filter((l) => l.listingType === "SALE");
    const byBhk = new Map();
    for (const l of rent) if (l.bedrooms) byBhk.set(l.bedrooms, [...(byBhk.get(l.bedrooms) ?? []), l.price]);
    const typeCounts = new Map();
    for (const l of pool) typeCounts.set(l.propertyType, (typeCounts.get(l.propertyType) ?? 0) + 1);
    const owners = (list) => list.filter((l) => sellerOf(state, l).type === "OWNER").length;
    return ok({
      asOf: istDay(),
      live: { rent: rent.length, sale: sale.length },
      medianRentByBhk: [...byBhk.entries()].filter(([, prices]) => prices.length >= 3).sort((a, b) => a[0] - b[0])
        .map(([bedrooms, prices]) => ({ bedrooms, median: median(prices), count: prices.length })),
      salePrice: sale.length >= 3 ? { min: Math.min(...sale.map((l) => l.price)), max: Math.max(...sale.map((l) => l.price)), count: sale.length } : null,
      typeMix: [...typeCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([propertyType, count]) => ({ propertyType, count })),
      ownerListings: { rent: owners(rent), sale: owners(sale) },
    }, PUBLIC(600));
  }, { group: "stats" });

  router.add("GET", "/api/v1/search/nearby-localities", ({ query, state }) => {
    const here = localityBySlug(query.get("localitySlug") ?? "");
    if (!here) return problem(404, "place_not_found", "No such locality");
    const size = Math.min(12, Number(query.get("size") ?? 6) || 6);
    const rows = localitiesIn(here.citySlug).filter((l) => l.slug !== here.slug).map((l) => {
      const live = state.listings.filter((x) => isLive(x) && x.localitySlug === l.slug);
      const twoBhk = live.filter((x) => x.listingType === "RENT" && x.bedrooms === 2).map((x) => x.price);
      return { slug: l.slug, urlSlug: l.urlSlug, name: l.name, distanceKm: haversineKm(here, l), liveListings: live.length, medianRent2Bhk: median(twoBhk) };
    });
    return ok(rows.sort((a, b) => a.distanceKm - b.distanceKm).slice(0, size), PUBLIC(3600));
  }, { group: "nearby" });

  router.add("GET", "/api/v1/search/map", ({ query, state }) => {
    const { criteria: c, error } = parseCriteria(query);
    if (error) return error;
    const bbox = (query.get("bbox") ?? "").split(",").map(Number);
    if (bbox.length !== 4 || bbox.some((n) => !Number.isFinite(n))) return problem(400, "invalid_parameter", "bbox=minLon,minLat,maxLon,maxLat");
    const [minLon, minLat, maxLon, maxLat] = bbox;
    const zoom = Number(query.get("zoom") ?? 12);
    const inBox = runSearch(state, c).filter((l) => l.latitude >= minLat && l.latitude <= maxLat && l.longitude >= minLon && l.longitude <= maxLon);
    const projected = inBox.map((l) => ({ l, s: summary(state, l) }));
    if (inBox.length > 200 || zoom < 13) {
      const cells = new Map();
      for (const { s } of projected) {
        const key = `${Math.round(s.latitude * 20) / 20},${Math.round(s.longitude * 20) / 20}`;
        const cell = cells.get(key) ?? { lat: 0, lon: 0, count: 0 };
        cell.lat += s.latitude;
        cell.lon += s.longitude;
        cell.count += 1;
        cells.set(key, cell);
      }
      return ok({ total: inBox.length, clusters: [...cells.values()].map((cell) => ({ lat: Math.round((cell.lat / cell.count) * 100) / 100, lon: Math.round((cell.lon / cell.count) * 100) / 100, count: cell.count })) }, PUBLIC(60));
    }
    return ok({ total: inBox.length, pins: projected.map(({ l, s }) => ({ id: l.id, ref: l.ref, slug: l.slug, lat: s.latitude, lon: s.longitude, price: l.price, bedrooms: l.bedrooms, listingType: l.listingType })) }, PUBLIC(60));
  }, { group: "map" });
}
