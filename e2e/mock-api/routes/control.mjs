// Test-only control endpoints (all under /__, never part of the real API):
//   GET  /__health                  liveness
//   GET  /__fixtures                the fixture catalogue (named refs, accounts, scenario keys)
//   GET|POST|DELETE /__scenario     read, merge or clear scenario switches
//   GET|DELETE /__recorded          recorded requests and events (?kind=…&since=ISO); kind=counts for placement counters
//   POST /__reset                   back to the fixtures
//   GET  /__tokens                  mint signed tokens (promo, unsub, leadverify, smscb) for tests
//   PATCH /__listings/{ref}         change a listing's fields (e.g. close a promoted listing)
//   PATCH /__users/{key or id}      change an account's profile fields without the API's checks (hostile seller names)
//   GET  /__img/…                   listing photos (small JPEGs)
//   GET  /__checkout.js             a stand-in for the payment gateway's checkout script
//   POST /__checkout/sign|fail|capture   what that script calls
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { NAMED } from "../data/listings.mjs";
import { CITIES, LOCALITIES } from "../data/places.mjs";
import { ALL_SURFACES, DEFAULT_LIVE_SURFACES } from "../data/billing.mjs";
import { DEMO_PASSWORD, MOCK_OTP_CODE } from "../data/users.mjs";
import { PUBLIC, json, ok, problem, raw, empty } from "../lib/http.mjs";
import { checkoutSignature, isoNow, istDay, signToken } from "../lib/util.mjs";
import { promotedItem } from "./search.mjs";
import { fulfil, pausePlacements } from "./billing.mjs";

const asset = (name) => readFileSync(fileURLToPath(new URL(`../assets/${name}`, import.meta.url)));
const IMAGES = [asset("listing-1.jpg"), asset("listing-2.jpg"), asset("listing-3.jpg")];
const OG = asset("og.jpg");

/** Scenario keys and the values each understands (besides the generic ones). */
export const SCENARIO_KEYS = {
  generic: "Any route group accepts: slow, slow:<ms>, timeout (10 s), 500, 503, slow-then-500, down (connection reset). Scope with value@text.",
  groups: [
    "places", "resolvePlace", "resolve", "seo", "detail", "views", "viewer", "similar", "properties", "reports", "sitemap", "buckets", "search",
    "suggest", "trending", "home", "promoted", "relaxations", "stats", "nearby", "map", "beacon", "clicks", "analytics", "reveal", "leadOtp", "leads",
    "enquiries", "crm", "auth", "otp", "account", "media", "moderation", "adminUsers", "placements", "packages", "entitlements", "checkout",
    "orders", "delivery", "billingDetails", "savedSearches", "unsubscribe", "shortlist", "compare", "notifications", "preferences",
    "webhook",
  ],
  special: {
    promoted: "empty | failopen (empty with max-age=10)",
    shuffle: "off (deterministic promoted order)",
    sms: "unavailable (503 sms_unavailable on every SMS OTP)",
    whatsapp: "on (WhatsApp OTP channel available)",
    leadOtp: "required (F-28: anonymous enquiries need an OTP)",
    reveal: "unavailable | rate-limited",
    reports: "rate-limited",
    suggest: "rate-limited",
    seo: "leak-address (the SEO detail carries a private listing's addressLine and exact coordinates, as a regressed API would)",
    views: "rate-limited",
    auth: "rate-limited (POST /auth/register answers 429)",
    media: "disabled | quota | reject | slow-processing",
    paidPlans: "off (409 paid_plans_disabled)",
    gateway: "mock (checkout names the mock gateway instead of razorpay)",
    webhook: "too-large (413 payload_too_large) | flood (429 rate_limited, Retry-After: 60)",
    surfacesLive: "comma list of surfaces on sale, or 'all' / 'default'",
    sitemap: "small-shards (shard size 10)",
    buckets: "paged (5 buckets a page)",
    legacyWeb: "on (shapes the pre-round-2 web reads: owner {id, fullName} on the public detail, never phone or email; /me/enquiries as a page)",
  },
};

const CHECKOUT_JS = `/* Stand-in for the payment gateway checkout script (local and CI only). */
(function () {
  var script = document.currentScript;
  var ORIGIN = script ? new URL(script.src).origin : "";
  function post(path, body) {
    return fetch(ORIGIN + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); });
  }
  function Gateway(options) { this.options = options || {}; this.handlers = {}; }
  Gateway.prototype.on = function (event, fn) { (this.handlers[event] = this.handlers[event] || []).push(fn); };
  Gateway.prototype.open = function () {
    var self = this, o = this.options;
    var box = document.createElement("div");
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", "Payment");
    box.setAttribute("data-testid", "test-gateway");
    box.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;z-index:2147483647";
    var amount = (Number(o.amount || 0) / 100).toLocaleString("en-IN");
    box.innerHTML = '<div style="background:#fff;padding:24px;border-radius:8px;min-width:280px;font:16px sans-serif">' +
      '<p style="margin:0 0 16px">' + (o.name || "Payment") + ': \\u20b9' + amount + '</p>' +
      '<button type="button" data-testid="test-gateway-pay">Pay \\u20b9' + amount + '</button> ' +
      '<button type="button" data-testid="test-gateway-decline">Decline payment</button> ' +
      '<button type="button" data-testid="test-gateway-close">Close</button></div>';
    document.body.appendChild(box);
    var done = function () { if (box.parentNode) box.parentNode.removeChild(box); };
    box.querySelector('[data-testid="test-gateway-pay"]').onclick = function () {
      post("/__checkout/sign", { gatewayOrderId: o.order_id }).then(function (resp) { done(); if (o.handler) o.handler(resp); });
    };
    box.querySelector('[data-testid="test-gateway-decline"]').onclick = function () {
      post("/__checkout/fail", { gatewayOrderId: o.order_id }).then(function (resp) {
        done();
        (self.handlers["payment.failed"] || []).forEach(function (fn) {
          fn({ error: { code: "BAD_REQUEST_ERROR", description: "Payment declined", reason: "payment_failed",
            metadata: { order_id: o.order_id, payment_id: resp.razorpay_payment_id } } });
        });
      });
    };
    box.querySelector('[data-testid="test-gateway-close"]').onclick = function () {
      done();
      if (o.modal && o.modal.ondismiss) o.modal.ondismiss();
    };
  };
  window.Razorpay = Gateway;
})();
`;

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
      accounts: state.users.map((u) => ({ key: u.key, email: u.email, phone: u.phone, role: u.role, phoneVerified: u.phoneVerified, password: u.hasPassword ? DEMO_PASSWORD : null, accessToken: `mock-access.${u.key}${u.sessionGeneration ? `~g${u.sessionGeneration}` : ""}` })),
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
      const ttl = channel === "WEB" ? 24 * 3600 : 30 * 24 * 3600; // DEC-59
      const token = signToken("promo", { p: placement.placementId, s: surface, l: listing.id, k: placement.scopeKey, n: 1, c: channel }, ttl, at(ttl));
      return ok({ token, placementId: placement.placementId, listingId: listing.id, item: expired ? null : promotedItem(state, placement, listing, 1, channel) });
    }
    if (purpose === "unsub") {
      const category = query.get("category");
      if (category) {
        // `user` is a seeded account's key or any account's id (accounts a test run registered have no key).
        const who = query.get("user") ?? "seeker";
        const user = state.userByKey(who) ?? state.userById(who);
        if (!user) return problem(404, "user_not_found", "No such account");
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
    if (body?.heldSince !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(String(body.heldSince))) return problem(400, "invalid_parameter", "heldSince is YYYY-MM-DD");
    // Free-text fields take values a backend without the contact-in-text check (BE1-18) keeps: the
    // mock's own POST refuses a number in the title or description (W2-GATE-1…3, 7 runtime checks).
    const allowed = ["status", "title", "description", "reraId", "addressLine", "price", "viewCount", "contactPreference", "conquestOptOut",
      "addressVisibility", "expiresAt", "closedAt"];
    for (const key of allowed) if (body && key in body) listing[key] = body[key];
    if (body && Array.isArray(body.captions)) {
      body.captions.forEach((caption, i) => { if (listing.images[i]) listing.images[i].caption = caption; });
    }
    if (body?.status && ["SOLD", "RENTED", "ARCHIVED", "EXPIRED"].includes(body.status)) listing.closedAt = listing.closedAt ?? isoNow();
    // A review hold pauses the listing's boosts (DEC-96); `heldSince` (YYYY-MM-DD) backdates the hold so a
    // test can see the held days credited on restore.
    if (body?.status === "PENDING_REVIEW") {
      pausePlacements(state, listing, body.heldSince ?? istDay());
    }
    listing.updatedAt = isoNow();
    listing.version += 1;
    return ok({ ref: listing.ref, status: listing.status });
  });

  // A boost bought days ago (its period starts earlier), so a backdated review hold has booked days to credit.
  router.add("PATCH", "/__placements/:id", ({ state, params, body }) => {
    const placement = state.placementById(params.id);
    if (!placement) return problem(404, "placement_not_found", "No such placement");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(body?.startsOn)) || body.startsOn > placement.endsOn) return problem(400, "invalid_parameter", "startsOn is YYYY-MM-DD, not after endsOn");
    placement.startsOn = body.startsOn;
    return ok({ placementId: placement.placementId, startsOn: placement.startsOn, endsOn: placement.endsOn });
  });

  // A seller's name, agency and RERA number as identity stores them: free text with only a length limit
  // (W2-GATE-1). The API's profile route checks the RERA number's shape, so tests seed hostile values here.
  router.add("PATCH", "/__users/:who", ({ state, params, body }) => {
    const user = state.userByKey(params.who) ?? state.userById(params.who);
    if (!user) return problem(404, "user_not_found", "No such account");
    for (const key of ["fullName", "sellerType", "agencyName", "agentReraNumber", "agentReraState"]) if (body && key in body) user[key] = body[key];
    user.sourceVersion = (user.sourceVersion ?? 1) + 1;
    return ok({ id: user.id, fullName: user.fullName, agencyName: user.agencyName ?? null, agentReraNumber: user.agentReraNumber ?? null });
  });

  router.add("GET", "/__img/*", ({ path }) => {
    if (path.endsWith("/og.jpg")) return raw(200, OG, "image/jpeg", PUBLIC(86400));
    const m = /\/(\d+)\.jpg$/.exec(path);
    const n = m ? Number(m[1]) : 1;
    return raw(200, IMAGES[(n - 1 + IMAGES.length) % IMAGES.length], "image/jpeg", PUBLIC(86400));
  });

  router.add("GET", "/__checkout.js", () => raw(200, Buffer.from(CHECKOUT_JS), "application/javascript; charset=utf-8", { "Cache-Control": "no-store" }));

  const orderByGatewayId = (state, id) => state.orders.find((o) => o.gatewayOrderId === id);
  router.add("POST", "/__checkout/sign", ({ state, body }) => {
    const order = orderByGatewayId(state, body?.gatewayOrderId);
    if (!order) return problem(404, "order_not_found", "No such order");
    const paymentId = `pay_${Math.random().toString(36).slice(2, 16)}`;
    return ok({ razorpay_payment_id: paymentId, razorpay_order_id: order.gatewayOrderId, razorpay_signature: checkoutSignature(order.gatewayOrderId, paymentId) });
  });
  router.add("POST", "/__checkout/fail", ({ state, body }) => {
    const order = orderByGatewayId(state, body?.gatewayOrderId);
    if (!order) return problem(404, "order_not_found", "No such order");
    if (order.status === "PENDING") {
      order.status = "FAILED";
      order.failureReason = body?.reason ?? "payment_declined";
    }
    return ok({ razorpay_payment_id: `pay_${Math.random().toString(36).slice(2, 16)}`, status: order.status });
  });
  router.add("POST", "/__checkout/capture", ({ state, body }) => {
    const order = orderByGatewayId(state, body?.gatewayOrderId);
    if (!order) return problem(404, "order_not_found", "No such order");
    if (order.status === "PENDING") fulfil(state, order);
    return json(200, { status: order.status });
  });
}
