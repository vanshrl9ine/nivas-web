// §3.15 saved searches with alert frequency and channels, unsubscribe
// (preview + POST + RFC 8058 one-click), shortlist, recently viewed, compare.
// Unsubscribe tokens: GET /__tokens?purpose=unsub&savedSearchId=… (or the
// seeded search, by default).
import { cityBySlug, localityBySlug } from "../data/places.mjs";
import { requireUser } from "../lib/auth.mjs";
import { PRIVATE, PUBLIC, empty, fieldErrors, json, ok, problem } from "../lib/http.mjs";
import { listingCard, page, summary } from "../lib/project.mjs";
import { facetsAndStats, matches, parseCriteria, runSearch } from "../lib/search.mjs";
import { isoNow, newId, verifyToken } from "../lib/util.mjs";

const FREQUENCIES = new Set(["INSTANT", "DAILY", "WEEKLY", "OFF"]);

function criteriaQuery(criteria) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(criteria ?? {})) {
    if (v === null || v === undefined || v === "") continue;
    if (Array.isArray(v)) v.forEach((x) => q.append(k, String(x)));
    else q.append(k, String(v));
  }
  return q;
}

function view(s) {
  return { id: s.id, name: s.name, criteria: s.criteria, alertFrequency: s.alertFrequency, channels: s.channels,
    lastAlertedAt: s.lastAlertedAt, createdAt: s.createdAt, newMatchCount: s.newMatchCount };
}

function upsertSearch(ctx, existing) {
  const { user, error } = requireUser(ctx);
  if (error) return error;
  const b = ctx.body ?? {};
  const errors = [];
  if (!String(b.name ?? "").trim()) errors.push({ field: "name", code: "required", message: "Name this search" });
  if (!b.criteria || typeof b.criteria !== "object") errors.push({ field: "criteria", code: "required", message: "Criteria are required" });
  let frequency = b.alertFrequency ?? existing?.alertFrequency ?? "INSTANT";
  if (frequency === "NONE") frequency = "OFF";
  if (!FREQUENCIES.has(frequency)) errors.push({ field: "alertFrequency", code: "invalid", message: "INSTANT, DAILY, WEEKLY or OFF" });
  if (b.criteria && !b.criteria.city && !(b.criteria.localitySlugs ?? []).length && !b.criteria.q) {
    errors.push({ field: "criteria.city", code: "required", message: "Choose a city" });
  }
  if (errors.length) return fieldErrors(errors);
  const { error: criteriaError } = parseCriteria(criteriaQuery(b.criteria));
  if (criteriaError) return criteriaError;
  const search = existing ?? { id: newId("saved"), ownerKey: user.key, lastAlertedAt: null, createdAt: isoNow(), newMatchCount: 0 };
  search.name = String(b.name).trim();
  search.criteria = b.criteria;
  search.alertFrequency = frequency;
  search.channels = { email: b.channels?.email ?? existing?.channels?.email ?? true, inApp: b.channels?.inApp ?? existing?.channels?.inApp ?? true };
  if (!existing) ctx.state.savedSearches.push(search);
  ctx.state.record("saved-search", { id: search.id, frequency, created: !existing });
  return json(existing ? 200 : 201, view(search), PRIVATE);
}

/**
 * Instant alerts (UAT-024): a listing that goes live notifies, in-app, the
 * owner of every INSTANT saved search it matches (not the seller's own). The
 * notification links to the search's results. Recorded as kind `alert`.
 */
export function alertInstantMatches(state, listing) {
  for (const search of state.savedSearches) {
    if (search.alertFrequency !== "INSTANT" || search.channels?.inApp === false || search.ownerKey === listing.ownerKey) continue;
    if (state.userByKey(search.ownerKey)?.enabled === false) continue; // a deleted account gets nothing
    const query = criteriaQuery(search.criteria);
    const { criteria } = parseCriteria(query);
    if (!criteria || !matches(state, listing, criteria)) continue;
    query.delete("page");
    state.notifications.push({
      id: newId("notification"),
      userKey: search.ownerKey,
      template: "saved_search.alert",
      title: `New home matches "${search.name}"`,
      body: listing.title,
      link: `/search?${query.toString()}`,
      createdAt: isoNow(),
      readAt: null,
      promotion: null,
    });
    search.lastAlertedAt = isoNow();
    search.newMatchCount = (search.newMatchCount ?? 0) + 1;
    state.record("alert", { savedSearchId: search.id, listingId: listing.id, channel: "IN_APP" });
  }
}

export function register(router) {
  router.add("GET", "/api/v1/saved-searches", (ctx) => {
    const { user, error } = requireUser(ctx);
    if (error) return error;
    return ok(ctx.state.savedSearches.filter((s) => s.ownerKey === user.key).map(view), PRIVATE);
  }, { group: "savedSearches" });

  router.add("POST", "/api/v1/saved-searches", (ctx) => upsertSearch(ctx, null), { group: "savedSearches" });

  router.add("GET", "/api/v1/saved-searches/unsubscribe/preview", ({ query, state }) => {
    const claims = verifyToken("unsub", query.get("t"));
    const search = claims ? state.savedSearches.find((s) => s.id === claims.s) : null;
    if (!search) return problem(400, "invalid_token", "This link is invalid or has expired");
    return ok({ searchName: search.name, scopes: ["SEARCH", "ALL"] }, PRIVATE);
  }, { group: "unsubscribe" });

  const unsubscribe = (state, token, scope) => {
    const claims = verifyToken("unsub", token);
    const search = claims ? state.savedSearches.find((s) => s.id === claims.s) : null;
    if (!search || !["SEARCH", "ALL"].includes(scope)) return problem(400, "invalid_token", "This link is invalid or has expired");
    const targets = scope === "ALL" ? state.savedSearches.filter((s) => s.ownerKey === search.ownerKey) : [search];
    for (const s of targets) s.alertFrequency = "OFF";
    state.record("unsubscribe", { scope, searches: targets.length });
    return empty(204);
  };

  router.add("POST", "/api/v1/saved-searches/unsubscribe", ({ body, state }) => unsubscribe(state, body?.token, body?.scope), { group: "unsubscribe" });
  router.add("POST", "/api/v1/saved-searches/unsubscribe/one-click", ({ query, body, state }) => {
    if (body?.["List-Unsubscribe"] !== "One-Click") return problem(400, "invalid_parameter", "Expected List-Unsubscribe=One-Click");
    return unsubscribe(state, query.get("t"), "SEARCH");
  }, { group: "unsubscribe" });

  const ownSearch = (ctx) => {
    const { user, error } = requireUser(ctx);
    if (error) return { error };
    const search = ctx.state.savedSearches.find((s) => s.id === ctx.params.id && s.ownerKey === user.key);
    return search ? { search } : { error: problem(404, "saved_search_not_found", "No such saved search") };
  };

  router.add("PUT", "/api/v1/saved-searches/:id", (ctx) => {
    const { search, error } = ownSearch(ctx);
    return error ?? upsertSearch(ctx, search);
  }, { group: "savedSearches" });

  router.add("DELETE", "/api/v1/saved-searches/:id", (ctx) => {
    const { search, error } = ownSearch(ctx);
    if (error) return error;
    ctx.state.savedSearches.splice(ctx.state.savedSearches.indexOf(search), 1);
    return empty(204);
  }, { group: "savedSearches" });

  router.add("GET", "/api/v1/saved-searches/:id/results", (ctx) => {
    const { search, error } = ownSearch(ctx);
    if (error) return error;
    const { criteria } = parseCriteria(criteriaQuery(search.criteria));
    const results = runSearch(ctx.state, criteria);
    const content = results.slice(0, criteria.size).map((l) => summary(ctx.state, l));
    return ok({ results: page(content, 0, criteria.size, results.length), ...facetsAndStats(ctx.state, results), tookMillis: 2 }, PRIVATE);
  }, { group: "savedSearches" });

  // -- shortlist, recently viewed, compare ------------------------------------------
  router.add("GET", "/api/v1/shortlist", (ctx) => {
    const { user, error } = requireUser(ctx);
    if (error) return error;
    return ok(ctx.state.shortlist.filter((s) => s.userKey === user.key).map((s) => ({
      listing: listingCard(ctx.state, ctx.state.listingByRef(s.ref)), note: s.note, savedAt: s.savedAt,
    })), PRIVATE);
  }, { group: "shortlist" });

  router.add("PUT", "/api/v1/shortlist/:id", (ctx) => {
    const { user, error } = requireUser(ctx);
    if (error) return error;
    const listing = ctx.state.listingByIdOrRef(ctx.params.id);
    if (!listing) return problem(404, "listing_not_found", "No such listing");
    const existing = ctx.state.shortlist.find((s) => s.userKey === user.key && s.ref === listing.ref);
    if (existing) existing.note = ctx.body?.note ?? existing.note;
    else ctx.state.shortlist.push({ userKey: user.key, ref: listing.ref, note: ctx.body?.note ?? null, savedAt: isoNow() });
    return empty(204);
  }, { group: "shortlist" });

  router.add("DELETE", "/api/v1/shortlist/:id", (ctx) => {
    const { user, error } = requireUser(ctx);
    if (error) return error;
    const listing = ctx.state.listingByIdOrRef(ctx.params.id);
    ctx.state.shortlist = ctx.state.shortlist.filter((s) => !(s.userKey === user.key && s.ref === listing?.ref));
    return empty(204);
  }, { group: "shortlist" });

  router.add("GET", "/api/v1/me/recently-viewed", (ctx) => {
    const key = ctx.user?.key ?? `viewer:${ctx.headers["x-viewer-id"]}`;
    const refs = ctx.state.recentlyViewed.get(key) ?? [];
    return ok(refs.map((ref) => ctx.state.listingByRef(ref)).filter(Boolean).map((l) => listingCard(ctx.state, l)), PRIVATE);
  }, { group: "shortlist" });

  router.add("GET", "/api/v1/compare", ({ query, state }) => {
    const ids = (query.getAll("ids").flatMap((v) => v.split(","))).filter(Boolean);
    if (ids.length < 2 || ids.length > 4) return problem(400, "invalid_parameter", "Compare 2 to 4 homes");
    const listings = ids.map((id) => state.listingByIdOrRef(id)).filter(Boolean);
    if (listings.length !== ids.length) return problem(404, "listing_not_found", "No such listing");
    const row = (label, get) => {
      const values = listings.map((l) => String(get(l) ?? "—"));
      return { label, values, differs: new Set(values).size > 1 };
    };
    const rows = [
      row("Price", (l) => l.price), row("Bedrooms", (l) => l.bedrooms), row("Carpet area (sq ft)", (l) => l.carpetAreaSqft),
      row("Furnishing", (l) => l.furnishing), row("Locality", (l) => localityBySlug(l.localitySlug)?.name), row("City", (l) => cityBySlug(l.citySlug).name),
      row("Floor", (l) => l.floorNumber), row("Facing", (l) => l.facing),
    ];
    return ok({ listings: listings.map((l) => listingCard(state, l)), rows, differingCount: rows.filter((r) => r.differs).length }, PUBLIC(60));
  }, { group: "compare" });
}
