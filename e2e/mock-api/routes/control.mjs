// Test-only control endpoints (all under /__, never part of the real API):
//   GET  /__health                  liveness
//   GET  /__fixtures                the fixture catalogue (named refs, accounts, scenario keys)
//   GET|POST|DELETE /__scenario     read, merge or clear scenario switches
//   GET|DELETE /__recorded          recorded requests and events (?kind=…&since=ISO); kind=counts for placement counters
//   POST /__reset                   back to the fixtures
//   GET  /__tokens                  mint signed tokens (promo, unsub, leadverify, smscb) for tests
//   PATCH /__listings/{ref}         change a listing's fields (e.g. close a promoted listing)
//   GET  /__img/…                   listing photos (small JPEGs)
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { NAMED } from "../data/listings.mjs";
import { CITIES, LOCALITIES } from "../data/places.mjs";
import { ALL_SURFACES, DEFAULT_LIVE_SURFACES } from "../data/billing.mjs";
import { DEMO_PASSWORD, MOCK_OTP_CODE } from "../data/users.mjs";
import { PUBLIC, ok, problem, raw, empty } from "../lib/http.mjs";
import { isoNow, signToken } from "../lib/util.mjs";
import { promotedItem } from "./search.mjs";

const asset = (name) => readFileSync(fileURLToPath(new URL(`../assets/${name}`, import.meta.url)));
const IMAGES = [asset("listing-1.jpg"), asset("listing-2.jpg"), asset("listing-3.jpg")];
const OG = asset("og.jpg");

/** Scenario keys and the values each understands (besides the generic ones). */
export const SCENARIO_KEYS = {
  generic: "Any route group accepts: slow, slow:<ms>, timeout (10 s), 500, 503, slow-then-500, down (connection reset). Scope with value@text.",
  groups: [
    "places", "resolvePlace", "resolve", "seo", "detail", "views", "viewer", "similar", "properties", "reports", "sitemap", "buckets", "search",
    "trending", "home", "promoted", "relaxations", "stats", "nearby", "map", "beacon", "clicks", "analytics", "reveal", "leadOtp", "leads",
    "enquiries", "crm", "auth", "otp", "account", "media", "moderation", "adminUsers", "placements", "packages", "entitlements", "checkout",
    "orders", "delivery", "billingDetails", "savedSearches", "unsubscribe", "shortlist", "compare", "notifications", "preferences",
  ],
  special: {
    promoted: "empty | failopen (empty with max-age=10)",
    shuffle: "off (deterministic promoted order)",
    sms: "unavailable (503 sms_unavailable on every SMS OTP)",
    whatsapp: "on (WhatsApp OTP channel available)",
    leadOtp: "required (F-28: anonymous enquiries need an OTP)",
    reveal: "unavailable | rate-limited",
    reports: "rate-limited",
    views: "rate-limited",
    auth: "rate-limited (POST /auth/register answers 429)",
    media: "disabled | quota | reject | slow-processing",
    paidPlans: "off (409 paid_plans_disabled)",
    gateway: "mock (checkout names the mock gateway instead of razorpay)",
    surfacesLive: "comma list of surfaces on sale, or 'all' / 'default'",
    sitemap: "small-shards (shard size 10)",
    buckets: "paged (5 buckets a page)",
    legacyWeb: "on (shapes the pre-round-2 web reads: owner {id, fullName} on the public detail, never phone or email; /me/enquiries as a page)",
  },
};

export function register(router, { startedAt }) {
  router.add("GET", "/__health", ({ options }) => ok({ ok: true, port: options.port, startedAt }));

  router.add("GET", "/__fixtures", ({ state }) => {
    const listing = (ref) => {
      const l = state.listingByRef(ref);
      return { ref: l.ref, id: l.id, slug: l.slug, status: l.status, path: `/properties/${l.slug}-${l.ref}` };
    };
    return ok({
      named: Object.fromEntries(Object.entries(NAMED).map(([name, ref]) => [name, listing(ref)])),
      listings: state.listings.map((l) => ({ ...listing(l.ref), citySlug: l.citySlug, localitySlug: l.localitySlug, listingType: l.listingType, propertyType: l.propertyType, bedrooms: l.bedrooms, ownerKey: l.ownerKey })),
      accounts: state.users.map((u) => ({ key: u.key, email: u.email, phone: u.phone, role: u.role, phoneVerified: u.phoneVerified, password: u.hasPassword ? DEMO_PASSWORD : null, accessToken: `mock-access.${u.key}` })),
      otpCode: MOCK_OTP_CODE,
      cities: CITIES,
      localities: LOCALITIES,
      placements: state.placements.map((p) => ({ key: p.key, placementId: p.placementId, surface: p.surface, scopeKey: p.scopeKey, listingRef: p.listingRef, status: p.status })),
      orders: state.orders.map((o) => ({ key: o.key, id: o.id, buyer: o.buyerKey, packageCode: o.packageCode, status: o.status })),
      savedSearches: state.savedSearches.map((s) => ({ id: s.id, owner: s.ownerKey, name: s.name })),
      scenarios: SCENARIO_KEYS,
    });
  });

  router.add("GET", "/__scenario", ({ state }) => ok({ scenarios: state.scenarios, liveSurfaces: state.liveSurfaces }));
  router.add("DELETE", "/__scenario", ({ state }) => {
    state.scenarios = {};
    state.liveSurfaces = [...ALL_SURFACES];
    return ok({ scenarios: state.scenarios, liveSurfaces: state.liveSurfaces });
  });
  router.add("POST", "/__scenario", ({ state, body }) => {
    if (!body || typeof body !== "object" || Array.isArray(body)) return problem(400, "invalid_parameter", "Send a JSON object of switches");
    for (const [key, value] of Object.entries(body)) {
      if (key === "surfacesLive") {
        state.liveSurfaces = value === "all" || !value ? [...ALL_SURFACES] : value === "default" ? [...DEFAULT_LIVE_SURFACES] : String(value).split(",").map((s) => s.trim());
        continue;
      }
      if (value === null || value === "" || value === "ok") delete state.scenarios[key];
      else state.scenarios[key] = String(value);
    }
    return ok({ scenarios: state.scenarios, liveSurfaces: state.liveSurfaces });
  });

  router.add("GET", "/__recorded", ({ state, query }) => {
    const kind = query.get("kind");
    if (kind === "counts") return ok([...state.counts.values()]);
    const since = query.get("since");
    return ok(state.recorded.filter((r) => (!kind || r.kind === kind) && (!since || r.at >= since)));
  });
  router.add("DELETE", "/__recorded", ({ state }) => {
    state.recorded = [];
    return empty(204);
  });
  router.add("POST", "/__reset", ({ state }) => {
    state.reset();
    return ok({ reset: true });
  });

  router.add("GET", "/__tokens", ({ state, query }) => {
    const purpose = query.get("purpose") ?? "promo";
    const expired = query.get("expired") === "1";
    const now = Math.floor(Date.now() / 1000);
    // An expired token: issued a lifetime and an hour ago.
    const at = (ttl) => (expired ? now - ttl - 3600 : now);
    if (purpose === "promo") {
      const listing = state.listingByIdOrRef(query.get("listing") ?? "b1r2k0a1");
      if (!listing) return problem(404, "listing_not_found", "No such listing");
      const surface = query.get("surface") ?? "ALERT_EMAIL";
      const placement = state.placements.find((p) => p.surface === surface && p.listingRef === listing.ref) ??
        { placementId: "00000000-0000-4000-8000-000000000000", surface, scopeKey: listing.citySlug };
      const channel = query.get("channel") ?? (surface === "ALERT_EMAIL" ? "EMAIL" : "WEB");
      const ttl = channel === "EMAIL" ? 30 * 24 * 3600 : 24 * 3600;
      const token = signToken("promo", { p: placement.placementId, s: surface, l: listing.id, k: placement.scopeKey, n: 1, c: channel }, ttl, at(ttl));
      return ok({ token, placementId: placement.placementId, listingId: listing.id, item: expired ? null : promotedItem(state, placement, listing, 1, channel) });
    }
    if (purpose === "unsub") {
      const category = query.get("category");
      if (category) {
        const user = state.userByKey(query.get("user") ?? "seeker");
        return ok({ token: signToken("unsub", { uid: user.id, cat: category }, 180 * 24 * 3600, at(180 * 24 * 3600)) });
      }
      const search = state.savedSearches.find((s) => s.id === query.get("savedSearchId")) ?? state.savedSearches[0];
      return ok({ token: signToken("unsub", { s: search.id, uid: state.userByKey(search.ownerKey).id }, 180 * 24 * 3600, at(180 * 24 * 3600)), savedSearchId: search.id });
    }
    if (purpose === "smscb") return ok({ token: signToken("smscb", { d: query.get("deliveryId") ?? "delivery-1" }, 7 * 24 * 3600, at(7 * 24 * 3600)) });
    return problem(400, "invalid_parameter", "purpose must be promo, unsub or smscb");
  });

  router.add("PATCH", "/__listings/:ref", ({ state, params, body }) => {
    const listing = state.listingByRef(params.ref);
    if (!listing) return problem(404, "listing_not_found", "No such listing");
    const allowed = ["status", "title", "price", "viewCount", "contactPreference", "conquestOptOut", "addressVisibility", "expiresAt", "closedAt"];
    for (const key of allowed) if (body && key in body) listing[key] = body[key];
    if (body?.status && ["SOLD", "RENTED", "ARCHIVED", "EXPIRED"].includes(body.status)) listing.closedAt = listing.closedAt ?? isoNow();
    listing.updatedAt = isoNow();
    listing.version += 1;
    return ok({ ref: listing.ref, status: listing.status });
  });

  router.add("GET", "/__img/*", ({ path }) => {
    if (path.endsWith("/og.jpg")) return raw(200, OG, "image/jpeg", PUBLIC(86400));
    const m = /\/(\d+)\.jpg$/.exec(path);
    const n = m ? Number(m[1]) : 1;
    return raw(200, IMAGES[(n - 1 + IMAGES.length) % IMAGES.length], "image/jpeg", PUBLIC(86400));
  });
}
