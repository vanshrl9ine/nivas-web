// §3.3 sitemap listing feed and §3.4 sitemap buckets. Scenario switches:
// `sitemap=small-shards` (shard size 10) and `buckets=paged` (5 per page), to
// exercise the web's paging without thousands of fixtures.
import { localityBySlug } from "../data/places.mjs";
import { PUBLIC, ok, problem } from "../lib/http.mjs";
import { isLive, sellerOf } from "../lib/project.mjs";

const maxIso = (a, b) => (a > b ? a : b);

function members(state) {
  // listing_no follows insertion order, so it is stable for the fixtures.
  return state.listings.map((l, i) => ({ l, no: i + 1 })).filter(({ l }) => isLive(l));
}

export function register(router) {
  router.add("GET", "/api/v1/seo/sitemap/listings", ({ state }) => {
    const shardSize = state.scenarios.sitemap === "small-shards" ? 10 : 10000;
    const shards = new Map();
    for (const { l, no } of members(state)) {
      const shard = Math.floor(no / shardSize);
      const s = shards.get(shard) ?? { shard, count: 0, lastModified: "" };
      s.count += 1;
      s.lastModified = maxIso(s.lastModified, l.updatedAt);
      shards.set(shard, s);
    }
    return ok({ shardSize, shards: [...shards.values()].sort((a, b) => a.shard - b.shard) }, PUBLIC(900));
  }, { group: "sitemap" });

  router.add("GET", "/api/v1/seo/sitemap/listings/:shard", ({ params, state }) => {
    const shardSize = state.scenarios.sitemap === "small-shards" ? 10 : 10000;
    const shard = Number(params.shard);
    if (!/^\d+$/.test(params.shard)) return problem(404, "shard_not_found", "No such shard");
    const items = members(state)
      .filter(({ no }) => Math.floor(no / shardSize) === shard)
      .sort((a, b) => a.no - b.no)
      .map(({ l }) => ({
        ref: l.ref, slug: l.slug, propertyType: l.propertyType, listingType: l.listingType,
        sellerType: sellerOf(state, l).type, lastModified: l.updatedAt, images: l.images.slice(0, 5).map((img) => img.url),
      }));
    if (items.length === 0) return problem(404, "shard_not_found", "No such shard");
    return ok({ shard, items }, PUBLIC(900));
  }, { group: "sitemap" });

  router.add("GET", "/api/v1/seo/sitemap/buckets", ({ query, state }) => {
    const pageSize = state.scenarios.buckets === "paged" ? 5 : 1000;
    const buckets = new Map();
    for (const { l } of members(state)) {
      const sellerType = sellerOf(state, l).type;
      // One bucket per listing (§3.4 composite aggregation): `localitySlug: null` holds only the
      // listings that have no locality, never a city-wide total (fe1-to-qa2 wave 1).
      const localitySlug = l.localitySlug ?? null;
      const key = [l.listingType, l.propertyType, l.bedrooms ?? "", sellerType, l.citySlug, localitySlug ?? ""].join("|");
      const b = buckets.get(key) ?? {
        listingType: l.listingType, propertyType: l.propertyType, bedrooms: l.bedrooms ?? null, sellerType, citySlug: l.citySlug,
        localitySlug, localityUrlSlug: localitySlug ? localityBySlug(localitySlug).urlSlug : null, count: 0, minPrice: null, lastModified: "",
      };
      b.count += 1;
      b.minPrice = b.minPrice === null ? l.price : Math.min(b.minPrice, l.price);
      b.lastModified = maxIso(b.lastModified, l.updatedAt);
      buckets.set(key, b);
    }
    const all = [...buckets.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([, b]) => b);
    let offset = 0;
    const after = query.get("after");
    if (after) {
      offset = Number(Buffer.from(after, "base64url").toString("utf8"));
      if (!Number.isInteger(offset) || offset < 0) return problem(400, "invalid_parameter", "Bad cursor");
    }
    const slice = all.slice(offset, offset + pageSize);
    const next = offset + pageSize < all.length ? Buffer.from(String(offset + pageSize)).toString("base64url") : null;
    return ok({ buckets: slice, after: next }, PUBLIC(900));
  }, { group: "buckets" });
}
