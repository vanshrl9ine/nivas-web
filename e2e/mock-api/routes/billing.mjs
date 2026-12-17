// §3.14 packages, checkout with a gateway block, orders in every state,
// delivery report, boosts (move/end) and GST billing details.
// Scenario switches: `paidPlans=off` (409 paid_plans_disabled),
// `surfacesLive=<comma list>` via POST /__scenario {"surfacesLive": "..."}
// (gated packages are omitted), `gateway=mock` (checkout names the mock gateway).
import { CAPACITY, PACKAGES, SURFACE_NAMES } from "../data/billing.mjs";
import { cityBySlug, localityBySlug } from "../data/places.mjs";
import { isSeller, requireUser } from "../lib/auth.mjs";
import { PRIVATE, PUBLIC, empty, fieldErrors, json, ok, problem, raw } from "../lib/http.mjs";
import { isLive, paginate } from "../lib/project.mjs";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { addDays, checkoutSignature, isValidGstin, istDay, isoNow, newId } from "../lib/util.mjs";

/** The gateway webhook secret of a dev stack (qa1's contract fixtures sign their example with it). */
export const WEBHOOK_DEV_SECRET = "dev-only-razorpay-webhook-secret-change-me";
const WEBHOOK_MAX_BYTES = 64 * 1024;
/** More bad signatures than this from one address in a minute answer 429 (DEC-63, BE2-08). */
const WEBHOOK_BAD_PER_MINUTE = 30;
/** An Idempotency-Key is 1 to 128 visible ASCII characters; anything else is 400. */
const IDEMPOTENCY_KEY = /^[\x21-\x7e]{1,128}$/;
const sha256 = (data) => createHash("sha256").update(data).digest("hex");

const pkgByCode = (code) => PACKAGES.find((p) => p.code === code) ?? null;
const isPlacementPackage = (p) => p.surfaces.length > 0;

/** The scope a placement of `surface` would have for `listing` (§3.10 slot table). */
export function scopeFor(surface, listing) {
  if (surface === "LOCALITY_TOP") return listing.localitySlug;
  if (surface === "ALERT_EMAIL" || surface === "NATIONAL_HOME_HERO") return "";
  return listing.citySlug;
}

function scopeName(scopeKey) {
  if (!scopeKey) return "All of India";
  return localityBySlug(scopeKey)?.name ?? cityBySlug(scopeKey)?.name ?? scopeKey;
}

/** GA's client id shape (MeasurementProtocolSender.CLIENT_ID): anything else is dropped, not refused. */
export const GA_CLIENT_ID = /^[0-9]{1,20}\.[0-9]{1,20}$/;
export function acceptableClientId(raw) {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return GA_CLIENT_ID.test(trimmed) ? trimmed : null;
}

const daysFrom = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / (24 * 3600 * 1000));
const later = (a, b) => (a > b ? a : b);
const earlier = (a, b) => (a < b ? a : b);
/** Booked days from `from` (or the start) to the end, inclusive (Placement.daysLeftFrom). */
const daysLeftFrom = (pl, from) => Math.max(0, daysFrom(later(from, pl.startsOn), pl.endsOn) + 1);
/** Booked days in [from, until) (Placement.daysBetween). */
const daysBetween = (pl, from, until) => Math.max(0, daysFrom(later(from, pl.startsOn), earlier(until, addDays(pl.endsOn, 1))));
const invoiceNumber = (order) => `NIV/2026-27/${order.id.slice(0, 6).toUpperCase()}`;

/**
 * A credit note for booked days not delivered (CreditNoteService, BE2-04, DEC-96): only on a paid order,
 * its share of the amount for the unused days, rounded down to the paisa, GST carved out the invoice's way.
 * The shape is the backend's `CreditNote` record (be2 79c4126): `amount` in rupees (`totalPaise / 100`) after `currency`.
 */
function credit(state, pl, unused, reason, heldFrom = null) {
  const order = state.orders.find((o) => o.key === pl.orderKey);
  if (!order || order.status !== "PAID" || unused <= 0) return null;
  const amountPaise = pkgByCode(order.packageCode).pricePaise - order.discountPaise;
  if (amountPaise <= 0) return null;
  const booked = daysFrom(pl.startsOn, pl.endsOn) + 1;
  const shares = state.placements.filter((x) => x.orderKey === order.key).length;
  const totalPaise = Math.floor((amountPaise * unused) / (booked * shares));
  if (totalPaise <= 0) return null;
  state.creditNoteSequence = (state.creditNoteSequence ?? 0) + 1;
  const taxablePaise = Math.round((totalPaise * 100) / 118);
  const intra = ((state.billingDetails.get(order.buyerKey)?.stateCode) ?? "29") === "29";
  const tax = totalPaise - taxablePaise;
  const note = {
    id: newId("credit-note"), number: `NIVCN/2026-27/${String(state.creditNoteSequence).padStart(6, "0")}`, placementId: pl.placementId,
    invoiceNumber: invoiceNumber(order), reason, daysUnused: unused, daysBooked: booked, currency: "INR", amount: totalPaise / 100, totalPaise, taxablePaise,
    cgstPaise: intra ? Math.floor(tax / 2) : 0, sgstPaise: intra ? tax - Math.floor(tax / 2) : 0, igstPaise: intra ? 0 : tax, issuedAt: isoNow(),
  };
  if (heldFrom) note.heldFrom = heldFrom;
  order.creditNotes.push(note);
  return note;
}

/** The day a paused placement is credited from: its first held day, if before today (DEC-96 e). */
const creditFrom = (pl, today) => (pl.pausedFrom && pl.pausedFrom < today ? pl.pausedFrom : today);

/** Releases one placement early (PlacementReleaseService.releaseCrediting): RELEASED, credited, pause ended. */
export function releasePlacement(state, pl, reason) {
  const today = istDay();
  if (pl.status !== "LIVE" || daysLeftFrom(pl, today) === 0) return null;
  const from = creditFrom(pl, today);
  pl.status = "RELEASED";
  pl.releasedOn = today;
  pl.releaseReason = reason;
  pl.pausedFrom = null;
  return credit(state, pl, daysLeftFrom(pl, from), reason);
}

/** A listing stopped being ACTIVE for good (SOLD, RENTED, ARCHIVED, EXPIRED, DRAFT): DEC-55 release. */
export function releasePlacements(state, listing) {
  for (const pl of state.placements) if (pl.listingRef === listing.ref && pl.status === "LIVE") releasePlacement(state, pl, "LISTING_CLOSED");
}

/**
 * DEC-96 (a), DEC-100 (a): a listing held for review pauses its live placements with days left; they keep
 * status LIVE and their slot, `pausedFrom` = the IST day (or `day`, for a hold the test backdates).
 */
export function pausePlacements(state, listing, day = istDay()) {
  for (const pl of state.placements) {
    if (pl.listingRef === listing.ref && pl.status === "LIVE" && !pl.pausedFrom && daysLeftFrom(pl, istDay()) > 0) pl.pausedFrom = day;
  }
}

/** DEC-96 (d): back live after review; each paused placement is credited [pausedFrom, today) as REVIEW_HOLD. */
export function resumePlacements(state, listing) {
  const today = istDay();
  for (const pl of state.placements) {
    if (pl.listingRef !== listing.ref || !pl.pausedFrom) continue;
    credit(state, pl, daysBetween(pl, pl.pausedFrom, today), "REVIEW_HOLD", pl.pausedFrom);
    pl.pausedFrom = null;
  }
}

const freeSlots = (state, surface, scope) =>
  Math.max(0, CAPACITY[surface] - state.placements.filter((p) => p.status === "LIVE" && p.surface === surface && p.scopeKey === scope).length);

function previewText(surface, listing) {
  const what = listing.bedrooms ? `${listing.bedrooms} BHK` : "home";
  const where = localityBySlug(listing.localitySlug)?.name ?? cityBySlug(listing.citySlug).name;
  const city = cityBySlug(listing.citySlug).name;
  const kind = listing.listingType === "RENT" ? "rent" : "sale";
  switch (surface) {
    case "SEARCH_TOP": return `Your ${what} in ${where} will appear at the top of ${kind} searches in ${city} that match it`;
    case "LOCALITY_TOP": return `Your ${what} will appear at the top of ${where} listings that match it`;
    case "SEARCH_SIDEBAR": return `Your ${what} will appear next to ${kind} searches in ${city} that match it`;
    case "SIMILAR_RAIL": return `Your ${what} will appear among similar homes on comparable listings in ${city}`;
    case "ALERT_EMAIL": return `Your ${what} will be featured in matching saved-search alerts`;
    default: return `Your ${what} will be featured on the ${city} home page`;
  }
}

function packageView(state, p, { scope, listing, user }) {
  const view = { ...p };
  view.freeSlots = scope !== null && scope !== undefined && isPlacementPackage(p)
    ? Object.fromEntries(p.surfaces.map((s) => [s, freeSlots(state, s, scope)])) : null;
  view.eligible = true;
  view.ineligibleReason = null;
  view.preview = [];
  if (listing && isPlacementPackage(p)) {
    if (listing.ownerKey !== user.key) view.ineligibleReason = "not_your_listing";
    else if (!isLive(listing)) view.ineligibleReason = "listing_not_active";
    view.preview = p.surfaces.map((surface) => {
      const scopeKey = scopeFor(surface, listing);
      return { surface, scopeKey, scopeName: scopeName(scopeKey), capacity: CAPACITY[surface], freeSlots: scopeKey === null ? 0 : freeSlots(state, surface, scopeKey), text: previewText(surface, listing) };
    });
    if (!view.ineligibleReason && view.preview.some((pv) => pv.freeSlots === 0)) view.ineligibleReason = "sold_out";
    view.eligible = view.ineligibleReason === null;
  }
  return view;
}

function deliveryOf(state, placement) {
  const listing = state.listingByRef(placement.listingRef);
  const today = istDay();
  const last = placement.endsOn < today ? placement.endsOn : today;
  const days = [];
  for (let day = placement.startsOn, i = 0; day <= last; day = addDays(day, 1), i += 1) {
    const live = [...state.counts.values()].filter((c) => c.placementId === placement.placementId && c.day === day);
    const sum = (f) => live.reduce((n, c) => n + c[f], 0);
    const eligible = !(listing?.closedAt && day > listing.closedAt.slice(0, 10));
    days.push({
      day,
      impressions: (eligible ? 20 + ((i * 7) % 13) : 0) + sum("impressions"),
      clicks: (eligible ? i % 3 : 0) + sum("clicks"),
      leads: (eligible && i % 7 === 0 ? 1 : 0) + sum("leads"),
      eligible,
    });
  }
  const total = (f) => days.reduce((n, d) => n + d[f], 0);
  const impressions = total("impressions");
  const clicks = total("clicks");
  const view = {
    placementId: placement.placementId, surface: placement.surface, surfaceName: SURFACE_NAMES[placement.surface], scopeKey: placement.scopeKey,
    scopeName: scopeName(placement.scopeKey), listingId: listing?.id ?? null, startsOn: placement.startsOn, endsOn: placement.endsOn,
    status: placement.status, impressions, clicks, ctr: impressions ? Math.round((clicks / impressions) * 1000) / 1000 : null, leads: total("leads"),
    days, ineligibleDays: days.filter((d) => !d.eligible).map((d) => d.day),
  };
  if (placement.surface === "ALERT_EMAIL") view.sends = impressions;
  return view;
}

/** DEC-61: what the buyer pays for — the scope of each surface, from the listing (first one at the top level). */
function bookedScope(p, listing) {
  if (!listing || !isPlacementPackage(p)) return { scopeKey: null, scopeName: null, scopes: [] };
  const scopes = p.surfaces.map((surface) => {
    const scopeKey = scopeFor(surface, listing);
    return { surface, scopeKey, scopeName: scopeKey === null ? null : scopeName(scopeKey) };
  });
  return { scopeKey: scopes[0].scopeKey, scopeName: scopes[0].scopeName, scopes };
}

function orderView(state, order) {
  const p = pkgByCode(order.packageCode);
  const listing = order.listingRef ? state.listingByRef(order.listingRef) : null;
  const amountPaise = p.pricePaise - order.discountPaise;
  const paid = order.status === "PAID" || order.status === "REFUNDED";
  const buyerDetails = state.billingDetails.get(order.buyerKey) ?? null;
  return {
    id: order.id, packageCode: p.code, packageName: p.name, status: order.status, amountPaise, amountRupees: amountPaise / 100, amount: amountPaise / 100,
    currency: "INR", propertyId: listing?.id ?? null, listingId: listing?.id ?? null, city: order.city ?? listing?.citySlug ?? null,
    failureReason: order.failureReason, paidAt: order.paidAt, createdAt: order.createdAt, expiresAt: order.expiresAt, retryOf: order.retryOf ?? null,
    listPricePaise: p.pricePaise, discountPaise: order.discountPaise, couponCode: order.couponCode, refundedAt: order.refundedAt,
    placements: state.placements.filter((pl) => pl.orderKey === order.key).map((pl) => ({
      placementId: pl.placementId, listingId: state.listingByRef(pl.listingRef)?.id ?? null, surface: pl.surface, scopeKey: pl.scopeKey,
      scopeName: scopeName(pl.scopeKey), startsOn: pl.startsOn, endsOn: pl.endsOn, status: pl.status,
      ...(pl.releasedOn ? { releasedOn: pl.releasedOn, releaseReason: pl.releaseReason } : {}),
      // DEC-96: the first held day while the listing is held for review; null otherwise (always sent).
      pausedFrom: pl.pausedFrom ?? null,
    })),
    creditNotes: order.creditNotes,
    ...bookedScope(p, listing),
    invoice: paid ? {
      number: `NIV/2026-27/${order.id.slice(0, 6).toUpperCase()}`,
      gstin: buyerDetails?.gstin ?? null,
      placeOfSupply: buyerDetails?.stateCode ?? "29",
      // {label, ratePercent, amount (rupees)} as fe2 types it; amountPaise kept for exact sums.
      taxLines: ((buyerDetails?.stateCode ?? "29") === "29" ? [["CGST", 9], ["SGST", 9]] : [["IGST", 18]]).map(([label, ratePercent]) => {
        const paise = Math.round((amountPaise * ratePercent) / 118);
        return { label, ratePercent, amount: paise / 100, amountPaise: paise };
      }),
    } : null,
  };
}

/** A tiny but valid one-page PDF. */
function invoicePdf(number) {
  const text = `Tax invoice ${number}`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    null,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  const stream = `BT /F1 18 Tf 72 760 Td (${text}) Tj ET`;
  objects[3] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  let pdf = "%PDF-1.4\n";
  const offsets = [];
  objects.forEach((o, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
}

function createOrder(ctx, user, body) {
  const { state } = ctx;
  if (ctx.state.scenarios.paidPlans === "off") return problem(409, "paid_plans_disabled", "Paid plans are not available yet");
  const p = pkgByCode(body?.packageCode);
  if (!p || p.pricePaise === 0) return problem(409, "package_unavailable", "This package is not available");
  if (p.surfaces.some((s) => !state.liveSurfaces.includes(s))) return problem(409, "package_unavailable", "This package is not on sale yet");
  // DEC-62: listingId is canonical; propertyId is a deprecated alias; both and different → 400.
  if (body.listingId && body.propertyId && body.listingId !== body.propertyId) {
    return problem(400, "invalid_parameter", "listingId and propertyId name different listings; send listingId only");
  }
  // DEC-61: a client-sent city or scope is ignored; the scope comes from the listing.
  let listing = null;
  if (isPlacementPackage(p)) {
    listing = state.listingByIdOrRef(body.listingId ?? body.propertyId ?? "");
    if (!listing || listing.ownerKey !== user.key || !isLive(listing)) return problem(400, "listing_not_eligible", "Choose one of your live listings");
    if (p.surfaces.some((s) => scopeFor(s, listing) === null || freeSlots(state, s, scopeFor(s, listing)) === 0)) return problem(409, "sold_out", "No slots left for this listing");
  }
  const discountPaise = String(body.couponCode ?? "").toUpperCase() === "WELCOME10" ? Math.round(p.pricePaise / 10) : 0;
  const key = newId("order");
  const order = {
    id: key, key, buyerKey: user.key, packageCode: p.code, status: "PENDING", listingRef: listing?.ref ?? null, city: listing?.citySlug ?? null,
    failureReason: null, paidAt: null, createdAt: isoNow(), expiresAt: new Date(Date.now() + ctx.options.orderPendingTtlMs).toISOString(),
    refundedAt: null, couponCode: discountPaise ? "WELCOME10" : null, discountPaise, gatewayOrderId: `order_${key.replace(/-/g, "").slice(0, 14)}`, creditNotes: [],
    // BE2-26: the web sends `analytics.gaClientId` only with analytics consent; one not of GA's shape is dropped.
    gaClientId: acceptableClientId(body.analytics?.gaClientId), retryOf: body.retryOf ?? null,
  };
  state.orders.push(order);
  const amountPaise = p.pricePaise - discountPaise;
  const gatewayName = state.scenarios.gateway === "mock" ? "mock" : "razorpay";
  state.record("checkout", { orderId: order.id, packageCode: p.code, gaClientId: order.gaClientId, retryOf: order.retryOf });
  return json(201, {
    orderId: order.id, status: "PENDING", amount: amountPaise / 100, currency: "INR", expiresAt: order.expiresAt,
    gateway: { name: gatewayName, keyId: "rzp_test_localonly", gatewayOrderId: order.gatewayOrderId, amountPaise, currency: "INR" },
    // the pre-round-2 fields, still read by the current web
    gatewayOrderId: order.gatewayOrderId, publicKey: "rzp_test_localonly", amountPaise, packageCode: p.code, packageName: p.name,
    listPricePaise: p.pricePaise, discountPaise, couponCode: order.couponCode,
    ...bookedScope(p, listing),
  }, PRIVATE);
}

/** Marks an order PAID and starts its placements (shared with the stub checkout). */
export function fulfil(state, order) {
  const p = pkgByCode(order.packageCode);
  order.status = "PAID";
  order.paidAt = isoNow();
  const listing = order.listingRef ? state.listingByRef(order.listingRef) : null;
  if (!listing) return;
  for (const surface of p.surfaces) {
    state.placements.push({
      placementId: newId("placement"), key: `${order.key}:${surface}`, surface, scopeKey: scopeFor(surface, listing), listingRef: listing.ref,
      packageCode: p.code, orderKey: order.key, slotIndex: 0, startsOn: istDay(), endsOn: addDays(istDay(), p.durationDays - 1), status: "LIVE",
    });
  }
}

export function register(router) {
  router.add("GET", "/api/v1/packages", (ctx) => {
    const { state, query } = ctx;
    let listing = null;
    if (query.get("listingId")) {
      const { error } = requireUser(ctx);
      if (error) return error;
      listing = state.listingByIdOrRef(query.get("listingId"));
      if (!listing) return problem(404, "listing_not_found", "No such listing");
    }
    const visible = PACKAGES.filter((p) => p.surfaces.every((s) => state.liveSurfaces.includes(s)));
    const scope = query.get("scope");
    return ok(visible.map((p) => packageView(state, p, { scope, listing, user: ctx.user })), listing ? PRIVATE : PUBLIC(60));
  }, { group: "packages" });

  router.add("GET", "/api/v1/me/entitlements", (ctx) => {
    const { user, error } = requireUser(ctx);
    if (error) return error;
    const plan = ctx.state.orders.find((o) => o.buyerKey === user.key && o.status === "PAID" && pkgByCode(o.packageCode).packageType === "LISTING");
    const p = pkgByCode(plan?.packageCode ?? "FREE_LISTING");
    const used = ctx.state.listings.filter((l) => l.ownerKey === user.key && l.status === "ACTIVE").length;
    return ok({ packageCode: p.code, packageName: p.name, expiresAt: plan ? addDays(plan.paidAt.slice(0, 10), p.durationDays) : null,
      listingsAllowed: p.listingQuota, listingsUsed: used, listingsRemaining: Math.max(0, p.listingQuota - used), autoVerify: false }, PRIVATE);
  }, { group: "entitlements" });

  router.add("POST", "/api/v1/checkout", (ctx) => {
    const { user, error } = requireUser(ctx);
    if (error) return error;
    if (!isSeller(user)) return problem(403, "forbidden", "Sellers only");
    const idem = ctx.headers["idempotency-key"];
    if (idem !== undefined && !IDEMPOTENCY_KEY.test(idem)) return problem(400, "invalid_parameter", "The Idempotency-Key is malformed");
    const cacheKey = idem ? `${user.key}:${idem}` : null;
    // The same key with the same purchase answers the first order again; with another purchase it is 409.
    const b = ctx.body ?? {};
    const purchase = JSON.stringify([b.packageCode ?? null, b.listingId ?? b.propertyId ?? null, b.couponCode ?? null]);
    if (cacheKey && ctx.state.idempotency.has(cacheKey)) {
      const first = ctx.state.idempotency.get(cacheKey);
      if (first.purchase !== undefined && first.purchase !== purchase) {
        return problem(409, "idempotency_key_reused", "This Idempotency-Key was already used for a different checkout");
      }
      return first.result ?? first;
    }
    const result = createOrder(ctx, user, b);
    if (cacheKey && result.status === 201) ctx.state.idempotency.set(cacheKey, { purchase, result });
    return result;
  }, { group: "checkout" });

  // The gateway's webhook (DEC-63, BE2-08): hex HMAC-SHA256 of the raw body with the webhook secret, in
  // X-Razorpay-Signature (or X-Nivas-Signature for the mock gateway). A bad signature is 401 and is kept only as
  // hashes; the body is capped at 64 KiB (413); over 30 bad signatures a minute from one address is 429.
  // Scenario `webhook`: too-large | flood force those answers.
  router.add("POST", "/api/v1/payments/webhook", (ctx) => {
    const { state, mode } = ctx;
    const raw = ctx.rawBody ?? Buffer.alloc(0);
    if (mode === "too-large" || ctx.tooLarge || (ctx.bodySize ?? raw.length) > WEBHOOK_MAX_BYTES) {
      return problem(413, "payload_too_large", "The webhook body is larger than 64 KiB");
    }
    const from = ctx.req?.socket?.remoteAddress ?? "unknown";
    const now = Date.now();
    state.webhookBadSignatures ??= new Map();
    const recent = (state.webhookBadSignatures.get(from) ?? []).filter((t) => now - t < 60_000);
    if (mode === "flood" || recent.length >= WEBHOOK_BAD_PER_MINUTE) {
      return problem(429, "rate_limited", "Too many requests", {}, { "Retry-After": "60" });
    }
    const sent = String(ctx.headers["x-razorpay-signature"] ?? ctx.headers["x-nivas-signature"] ?? "");
    const want = createHmac("sha256", WEBHOOK_DEV_SECRET).update(raw).digest("hex");
    const good = /^[0-9a-f]{64}$/.test(sent) && timingSafeEqual(Buffer.from(sent), Buffer.from(want));
    if (!good) {
      recent.push(now);
      state.webhookBadSignatures.set(from, recent);
      state.record("webhook-rejected", { bodySha256: sha256(raw), bodyBytes: raw.length, signatureSha256: sent ? sha256(sent) : null });
      return problem(401, "invalid_signature", "The webhook signature is not valid");
    }
    const eventId = ctx.headers["x-razorpay-event-id"] ?? null;
    state.webhookEvents ??= new Set();
    if (eventId && state.webhookEvents.has(eventId)) return empty(200);
    if (eventId) state.webhookEvents.add(eventId);
    const event = ctx.body ?? {};
    const payment = event?.payload?.payment?.entity;
    if (event.event === "payment.captured" && payment) {
      const order = state.orders.find((o) => o.gatewayOrderId === payment.order_id);
      const p = order ? pkgByCode(order.packageCode) : null;
      const amountPaise = p ? p.pricePaise - order.discountPaise : null;
      if (order && order.status === "PENDING" && payment.amount === amountPaise && payment.currency === "INR") fulfil(state, order);
      state.record("webhook", { event: event.event, orderId: order?.id ?? null, status: order?.status ?? null });
    }
    return empty(200);
  }, { group: "webhook" });

  const buyerOrder = (ctx) => {
    const { user, error } = requireUser(ctx);
    if (error) return { error };
    const order = ctx.state.orderById(ctx.params.id);
    if (!order || (order.buyerKey !== user.key && user.role !== "ADMIN")) return { error: problem(404, "order_not_found", "No such order") };
    return { user, order };
  };

  router.add("GET", "/api/v1/orders", (ctx) => {
    const { user, error } = requireUser(ctx);
    if (error) return error;
    const mine = ctx.state.orders.filter((o) => o.buyerKey === user.key).sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
    return ok(paginate(mine.map((o) => orderView(ctx.state, o)), ctx.query), PRIVATE);
  }, { group: "orders" });

  router.add("GET", "/api/v1/orders/:id", (ctx) => {
    const { order, error } = buyerOrder(ctx);
    if (error) return error;
    if (order.status === "PENDING" && Date.parse(order.expiresAt) < Date.now()) order.status = "EXPIRED";
    return ok(orderView(ctx.state, order), PRIVATE);
  }, { group: "orders" });

  router.add("POST", "/api/v1/orders/:id/confirm", (ctx) => {
    const { order, error } = buyerOrder(ctx);
    if (error) return error;
    const { gatewayOrderId, gatewayPaymentId, signature } = ctx.body ?? {};
    if (gatewayOrderId !== order.gatewayOrderId || !gatewayPaymentId || signature !== checkoutSignature(gatewayOrderId, gatewayPaymentId)) {
      return problem(400, "invalid_signature", "The payment could not be verified");
    }
    if (order.status === "PENDING") fulfil(ctx.state, order);
    return ok({ status: order.status }, PRIVATE);
  }, { group: "orders" });

  router.add("POST", "/api/v1/orders/:id/cancel", (ctx) => {
    const { order, error } = buyerOrder(ctx);
    if (error) return error;
    if (order.status !== "PENDING") return problem(409, "order_not_pending", "Only a pending order can be cancelled");
    order.status = "CANCELLED";
    return ok({ status: "CANCELLED" }, PRIVATE);
  }, { group: "orders" });

  router.add("POST", "/api/v1/orders/:id/retry", (ctx) => {
    const { user, order, error } = buyerOrder(ctx);
    if (error) return error;
    if (!["FAILED", "EXPIRED", "CANCELLED"].includes(order.status)) {
      return problem(409, "order_not_retryable", `Only a failed, expired or cancelled order can be tried again; this one is ${order.status}`);
    }
    // One retry per order (B2-W2-1): a second one is refused; pay the newer order.
    if (ctx.state.orders.some((o) => o.retryOf === order.id)) {
      return problem(409, "order_not_retryable", "This order has been tried again already; pay the newer order");
    }
    const listing = order.listingRef ? ctx.state.listingByRef(order.listingRef) : null;
    const result = createOrder(ctx, user, { packageCode: order.packageCode, listingId: listing?.id, couponCode: order.couponCode,
      analytics: { gaClientId: order.gaClientId }, retryOf: order.id });
    // A FAILED order is closed in the same transaction: CANCELLED, failureReason "retried" (PaymentOrder.supersede).
    if (result.status === 201 && order.status === "FAILED") {
      order.status = "CANCELLED";
      order.failureReason = "retried";
    }
    return result;
  }, { group: "orders" });

  router.add("GET", "/api/v1/orders/:id/invoice", (ctx) => {
    const { order, error } = buyerOrder(ctx);
    if (error) return error;
    if (order.status !== "PAID" && order.status !== "REFUNDED") return problem(404, "invoice_not_found", "Only a paid order is invoiced");
    const v = orderView(ctx.state, order);
    const tax = (label) => v.invoice.taxLines.find((t) => t.label === label)?.amountPaise ?? 0;
    const total = v.amountPaise;
    return ok({
      invoiceNumber: v.invoice.number, financialYear: "2026-27", issuedAt: order.paidAt, orderId: order.id, packageCode: v.packageCode,
      packageName: v.packageName, currency: "INR", listPricePaise: v.listPricePaise, discountPaise: v.discountPaise, couponCode: v.couponCode,
      totalPaise: total, totalRupees: total / 100, taxablePaise: total - tax("CGST") - tax("SGST") - tax("IGST"), cgstPaise: tax("CGST"),
      sgstPaise: tax("SGST"), igstPaise: tax("IGST"), gstRatePercent: 18, supplyType: tax("IGST") ? "INTER_STATE" : "INTRA_STATE",
      sellerState: "29", placeOfSupply: v.invoice.placeOfSupply, buyerGstin: v.invoice.gstin,
    }, PRIVATE);
  }, { group: "orders" });

  router.add("GET", "/api/v1/orders/:id/invoice.pdf", (ctx) => {
    const { order, error } = buyerOrder(ctx);
    if (error) return error;
    if (order.status !== "PAID" && order.status !== "REFUNDED") return problem(404, "invoice_not_found", "Only a paid order is invoiced");
    const number = orderView(ctx.state, order).invoice.number;
    return raw(200, invoicePdf(number), "application/pdf", { ...PRIVATE, "Content-Disposition": `attachment; filename="invoice-${order.id.slice(0, 8)}.pdf"` });
  }, { group: "orders" });

  router.add("GET", "/api/v1/orders/:id/delivery", (ctx) => {
    const { order, error } = buyerOrder(ctx);
    if (error) return error;
    const placements = ctx.state.placements.filter((p) => p.orderKey === order.key).map((p) => deliveryOf(ctx.state, p));
    return ok({ orderId: order.id, refreshedAt: isoNow(), placements }, PRIVATE);
  }, { group: "delivery" });

  router.add("GET", "/api/v1/orders/:id/delivery.csv", (ctx) => {
    const { order, error } = buyerOrder(ctx);
    if (error) return error;
    const rows = ctx.state.placements.filter((p) => p.orderKey === order.key).flatMap((p) => {
      const d = deliveryOf(ctx.state, p);
      return d.days.map((day) => [day.day, d.surface, d.scopeKey, day.impressions, day.clicks, day.leads].join(","));
    });
    return raw(200, Buffer.from(`date,surface,scope,impressions,clicks,leads\n${rows.join("\n")}\n`), "text/csv; charset=utf-8",
      { ...PRIVATE, "Content-Disposition": `attachment; filename="delivery-${order.id.slice(0, 8)}.csv"` });
  }, { group: "delivery" });

  // -- boosts (BE2-20, BE2-04) ------------------------------------------------------
  const ownedPlacement = (ctx) => {
    const { user, error } = requireUser(ctx);
    if (error) return { error };
    const placement = ctx.state.placementById(ctx.params.id);
    const order = placement ? ctx.state.orders.find((o) => o.key === placement.orderKey) : null;
    if (!placement || order?.buyerKey !== user.key) return { error: problem(404, "placement_not_found", "No such placement") };
    return { user, placement };
  };

  router.add("GET", "/api/v1/placements/mine", (ctx) => {
    const { user, error } = requireUser(ctx);
    if (error) return error;
    const keys = new Set(ctx.state.orders.filter((o) => o.buyerKey === user.key).map((o) => o.key));
    const listingId = ctx.query.get("listingId");
    const listing = listingId ? ctx.state.listingByIdOrRef(listingId) : null;
    return ok(ctx.state.placements.filter((p) => keys.has(p.orderKey) && (!listingId || p.listingRef === listing?.ref)).map((p) => deliveryOf(ctx.state, p)), PRIVATE);
  }, { group: "placements" });

  router.add("POST", "/api/v1/placements/:id/move", (ctx) => {
    const { user, placement, error } = ownedPlacement(ctx);
    if (error) return error;
    if (placement.status !== "LIVE") return problem(409, "placement_not_active", "This boost has already been moved or ended");
    const target = ctx.state.listingByIdOrRef(ctx.body?.targetListingId ?? "");
    if (!target || target.ownerKey !== user.key) return problem(404, "listing_not_found", "No such listing");
    if (!isLive(target)) return problem(400, "listing_not_eligible", "Choose a live listing");
    if (scopeFor(placement.surface, target) !== placement.scopeKey) return problem(409, "scope_mismatch", "The new listing is in another city or locality");
    if (ctx.state.placements.some((p) => p !== placement && p.status === "LIVE" && p.surface === placement.surface && p.listingRef === target.ref)) {
      return problem(409, "already_promoted", "That listing already has this boost");
    }
    const from = placement.listingRef;
    // A move ends a review-hold pause; the held days are credited (DEC-96 e).
    if (placement.pausedFrom) {
      const today = istDay();
      credit(ctx.state, placement, daysBetween(placement, placement.pausedFrom, today), "REVIEW_HOLD", placement.pausedFrom);
      placement.pausedFrom = null;
    }
    placement.listingRef = target.ref;
    placement.status = "LIVE";
    ctx.state.record("placement-move", { placementId: placement.placementId, from, to: target.ref });
    return ok(deliveryOf(ctx.state, placement), PRIVATE);
  }, { group: "placements" });

  router.add("POST", "/api/v1/placements/:id/end", (ctx) => {
    const { placement, error } = ownedPlacement(ctx);
    if (error) return error;
    if (placement.status !== "LIVE") return problem(409, "placement_not_active", "This boost has already been moved or ended");
    // BoostManagementService.end: released from today (OWNER_ENDED), credited from the first held day if paused.
    const creditNote = releasePlacement(ctx.state, placement, "OWNER_ENDED");
    return ok({ ...deliveryOf(ctx.state, placement), creditNote }, PRIVATE);
  }, { group: "placements" });

  // -- GST billing details (BE2-21) -----------------------------------------------
  router.add("GET", "/api/v1/me/billing-details", (ctx) => {
    const { user, error } = requireUser(ctx);
    if (error) return error;
    const details = ctx.state.billingDetails.get(user.key);
    return details ? ok(details, PRIVATE) : empty(204, PRIVATE);
  }, { group: "billingDetails" });

  router.add("PUT", "/api/v1/me/billing-details", (ctx) => {
    const { user, error } = requireUser(ctx);
    if (error) return error;
    const b = ctx.body ?? {};
    if (b.gstin && !isValidGstin(String(b.gstin).toUpperCase())) return problem(400, "invalid_gstin", "Check the GSTIN");
    const errors = [];
    for (const f of ["legalName", "addressLine1", "city", "pincode"]) if (!b[f]) errors.push({ field: f, code: "required", message: "Required" });
    if (b.pincode && !/^\d{6}$/.test(String(b.pincode))) errors.push({ field: "pincode", code: "invalid", message: "Six digits" });
    if (errors.length) return fieldErrors(errors);
    const gstin = b.gstin ? String(b.gstin).toUpperCase() : null;
    const details = { legalName: b.legalName, gstin, addressLine1: b.addressLine1, addressLine2: b.addressLine2 ?? null, city: b.city,
      stateCode: gstin ? gstin.slice(0, 2) : b.stateCode ?? null, pincode: String(b.pincode) };
    ctx.state.billingDetails.set(user.key, details);
    return ok(details, PRIVATE);
  }, { group: "billingDetails" });
}
