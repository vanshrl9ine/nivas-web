// §3.1 Places: cities, resolve (OK / MOVED / 404), localities.
import { CITIES, LOCALITY_MOVES, PLACES_VERSION, cityBySlug, findCity, localitiesIn, localityByUrlSlug } from "../data/places.mjs";
import { PUBLIC, ok, problem } from "../lib/http.mjs";

const PLACE_HEADERS = { ...PUBLIC(3600), ETag: `W/"places-v${PLACES_VERSION}"` };
const SLUGGISH = /^[a-z0-9-]{1,80}$/i;

const localityResponse = (l) => {
  const city = cityBySlug(l.citySlug);
  return { id: l.id, slug: l.slug, urlSlug: l.urlSlug, name: l.name, city: city.name, state: city.state, latitude: l.latitude, longitude: l.longitude };
};

export function register(router) {
  router.add("GET", "/api/v1/places/cities", () =>
    ok(
      CITIES.filter((c) => c.active)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map(({ slug, name, state, latitude, longitude, active, pincodePrefixes }) => ({ slug, name, state, latitude, longitude, active, pincodePrefixes })),
      PLACE_HEADERS,
    ), { group: "places" });

  router.add("GET", "/api/v1/places/resolve", ({ query }) => {
    const cityIn = query.get("city");
    const localityIn = query.get("locality");
    if (!cityIn || !SLUGGISH.test(cityIn) || (localityIn !== null && !SLUGGISH.test(localityIn))) {
      return problem(400, "invalid_parameter", "city (and locality) must be slugs");
    }
    const found = findCity(cityIn);
    if (!found) return problem(404, "place_not_found", `No city ${cityIn}`);
    const { city, alias } = found;
    const cityFull = { slug: city.slug, name: city.name, state: city.state, latitude: city.latitude, longitude: city.longitude };
    if (localityIn === null) {
      return ok(alias ? { state: "MOVED", city: { slug: city.slug }, locality: null } : { state: "OK", city: cityFull, locality: null }, PLACE_HEADERS);
    }
    const key = localityIn.toLowerCase();
    const locality = localityByUrlSlug(city.slug, key);
    if (locality) {
      if (alias) return ok({ state: "MOVED", city: { slug: city.slug }, locality: { urlSlug: locality.urlSlug } }, PLACE_HEADERS);
      return ok({
        state: "OK",
        city: cityFull,
        locality: { slug: locality.slug, urlSlug: locality.urlSlug, name: locality.name, latitude: locality.latitude, longitude: locality.longitude },
      }, PLACE_HEADERS);
    }
    const moved = LOCALITY_MOVES[`${city.slug}/${key}`];
    if (moved) return ok({ state: "MOVED", city: { slug: city.slug }, locality: { urlSlug: moved } }, PLACE_HEADERS);
    return problem(404, "place_not_found", `No locality ${localityIn} in ${city.name}`);
  }, { group: "resolvePlace" });

  router.add("GET", "/api/v1/localities/cities", () =>
    ok(CITIES.filter((c) => c.active).map((c) => c.name).sort(), PLACE_HEADERS), { group: "places" });

  router.add("GET", "/api/v1/localities", ({ query }) => {
    const found = findCity(query.get("city"));
    if (!found) return ok([], PUBLIC(3600));
    return ok(localitiesIn(found.city.slug).map(localityResponse), PUBLIC(3600));
  }, { group: "places" });

  router.add("GET", "/api/v1/localities/suggest", ({ query }) => {
    const q = (query.get("q") ?? "").trim().toLowerCase();
    const found = query.get("city") ? findCity(query.get("city")) : null;
    const pool = found ? localitiesIn(found.city.slug) : CITIES.filter((c) => c.active).flatMap((c) => localitiesIn(c.slug));
    return ok(pool.filter((l) => !q || l.name.toLowerCase().includes(q) || l.urlSlug.includes(q)).slice(0, 10).map(localityResponse), PUBLIC(300));
  }, { group: "places" });
}
