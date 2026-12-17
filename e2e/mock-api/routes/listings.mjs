// §3.2 listing identity and SEO detail, the public detail, view beacon,
// viewer, similar homes (§3.4), the seller's listing CRUD and reports (§3.13).
import { PLACES_VERSION, cityBySlug, findCity, localityBySlug, LOCALITIES } from "../data/places.mjs";
import { PUBLIC, PRIVATE, empty, fieldErrors, json, ok, problem } from "../lib/http.mjs";
import { isSeller, requireUser } from "../lib/auth.mjs";
import { goneInfo, isGone, isLive, ownerDetail, ownerListing, page, publicDetail, sellerOf, seoDetail, summary } from "../lib/project.mjs";
import { median } from "../lib/search.mjs";
import { alertInstantMatches } from "./engagement.mjs";
import { acceptableClientId, pausePlacements, releasePlacements } from "./billing.mjs";
import { REF_PATTERN, UUID_PATTERN, httpDate, isoNow, listingSlug, newId, newRef } from "../lib/util.mjs";

export const BOT_PATTERN = /googlebot|bingbot|adsbot-google|facebookexternalhit|whatsapp|slurp|duckduckbot|yandexbot|applebot|lighthouse|bot|crawler|spider|preview/i;

const STATE_CODES = { Karnataka: "KA", Maharashtra: "MH", "Tamil Nadu": "TN", Delhi: "DL", Haryana: "HR", Telangana: "TG", Rajasthan: "RJ", Kerala: "KL", "Uttar Pradesh": "UP" };
const CONTACT_IN_TEXT = /(\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const REPORT_REASONS = new Set(["ALREADY_GONE", "WRONG_PRICE", "WRONG_PHOTOS_OR_LOCATION", "AGENT_AS_OWNER", "FRAUD_ADVANCE_PAYMENT", "OFFENSIVE", "OTHER"]);
const CLOSING = new Set(["SOLD", "RENTED", "ARCHIVED"]);

function resolveBody(listing) {
  const base = {
    state: isGone(listing) ? "GONE" : "LIVE",
    id: listing.id,
    ref: listing.ref,
    slug: listing.slug,
    citySlug: listing.citySlug,
    localityUrlSlug: listing.localityUrlSlug,
    listingType: listing.listingType,
    propertyType: listing.propertyType,
    bedrooms: listing.bedrooms,
  };
  return isGone(listing) ? { ...base, status: listing.status, closedAt: listing.closedAt } : base;
}

// Releases live placements when a listing closes (BE2-04, DEC-55), credited from a review hold's first day (DEC-96 e).
export { releasePlacements };

export const CONTACT_DETAILS = "contact_details_in_text";
export const DUPLICATE_OWN = "duplicate_own_listing";
/** PublishChecks at 72eb323: one message for every field contact details are found in, and the problem's detail. */
export const CONTACT_MESSAGE = "Contact details can't go in the description. Seekers reach you through Nivas.";
export const DUPLICATE_MESSAGE = "You already have this home live.";
const area = (l) => l.carpetAreaSqft ?? l.builtUpAreaSqft ?? null;

/**
 * The publish checks that refuse (F-26 checks 1 and 2, PublishChecks.requireAllowed at 72eb323, DEC-99 a, c):
 * contact details in the title, the description or a photo caption (`images[i].caption`, review B1-W3-6),
 * each on its own field; then the same seller's other ACTIVE listing in the same locality with the same
 * listing and property type and bedrooms (or, without bedrooms, the same area) at a price within ±5 %, on
 * field `listing` (form-level). Listings without a locality are not compared. [] when it may go live.
 */
export function publishCheckErrors(state, listing) {
  const errors = [];
  const contact = (field, text) => {
    if (CONTACT_IN_TEXT.test(text ?? "")) errors.push({ field, code: CONTACT_DETAILS, message: CONTACT_MESSAGE });
  };
  contact("title", listing.title);
  contact("description", listing.description);
  (listing.images ?? []).forEach((image, i) => contact(`images[${i}].caption`, image.caption));
  if (errors.length) return errors;
  const price = Number(listing.price);
  const twin = listing.localitySlug && Number.isFinite(price) && state.listings.some((l) => l.ownerKey === listing.ownerKey &&
    l.id !== listing.id && l.status === "ACTIVE" && l.localitySlug === listing.localitySlug && l.listingType === listing.listingType &&
    l.propertyType === listing.propertyType && (l.bedrooms ?? null) === (listing.bedrooms ?? null) &&
    (l.bedrooms != null || (area(l) !== null && area(l) === area(listing))) && l.price >= price * 0.95 && l.price <= price * 1.05);
  return twin ? [{ field: "listing", code: DUPLICATE_OWN, message: DUPLICATE_MESSAGE }] : [];
}

/** 400 validation_failed with the checks, its detail the first check's message (ValidationException). */
export const publishCheckProblem = (errors) => fieldErrors(errors, errors[0].message);

export function register(router) {
  // -- SEO detail and resolver (BE1-04) ---------------------------------------
  router.add("GET", "/api/v1/seo/listings/resolve", ({ query, state }) => {
    const ref = query.get("ref");
    const id = query.get("id");
    if ((!ref && !id) || (ref && !REF_PATTERN.test(ref)) || (id && !UUID_PATTERN.test(id))) {
      return problem(400, "invalid_parameter", "Give a valid ref or id");
    }
    const listing = ref ? state.listingByRef(ref) : state.listingById(id);
    if (!listing || (!isLive(listing) && !isGone(listing))) return problem(404, "listing_not_found", "No such listing");
    return ok(resolveBody(listing), PUBLIC(60));
  }, { group: "resolve" });

  router.add("GET", "/api/v1/seo/listings/:ref", ({ params, state, mode }) => {
    if (!REF_PATTERN.test(params.ref)) return problem(400, "invalid_parameter", "Malformed ref");
    const listing = state.listingByRef(params.ref);
    if (listing && isLive(listing)) {
      const body = seoDetail(state, listing);
      // An API regression that slips a private address through (F-27): the web must still not publish it.
      if (mode === "leak-address") Object.assign(body, { addressLine: listing.addressLine, latitude: listing.latitude, longitude: listing.longitude });
      return ok(body, {
        // listing-service's form: the listing's version, the places registry's and its seller's profile (§3.2).
        ETag: `W/"${listing.ref}-v${listing.version}-p${PLACES_VERSION}-s${state.userByKey(listing.ownerKey)?.sourceVersion ?? 1}"`,
        "Last-Modified": httpDate(listing.updatedAt),
        "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600",
      });
    }
    if (listing && isGone(listing)) {
      // Not problem+json: the body is exactly GoneInfo, whose `status` is the listing status (§3.2).
      return json(410, goneInfo(listing), PUBLIC(300));
    }
    return problem(404, "listing_not_found", "No such listing");
  }, { group: "seo" });

  // -- the seller's own listings (before /properties/:id) ---------------------
  router.add("GET", "/api/v1/properties/mine", (ctx) => {
    const { user, error } = requireUser(ctx);
    if (error) return error;
    const { query, state } = ctx;
    const size = Number(query.get("size") ?? 20);
    if (!Number.isInteger(size) || size < 1 || size > 100) return problem(400, "invalid_parameter", "size must be 1 to 100");
    const pageIndex = Math.max(0, Number(query.get("page") ?? 0) || 0);
    const status = query.get("status");
    const mine = state.listings
      .filter((l) => l.ownerKey === user.key && (!status || l.status === status))
      .sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "") || b.id.localeCompare(a.id));
    return ok(page(mine.slice(pageIndex * size, pageIndex * size + size).map(ownerListing), pageIndex, size, mine.length), PRIVATE);
  }, { group: "properties" });

  router.add("POST", "/api/v1/properties", (ctx) => upsert(ctx, null), { group: "properties" });

  // -- public detail, beacon, viewer, similar ---------------------------------
  router.add("GET", "/api/v1/properties/:id", ({ params, state }) => {
    const listing = state.listingByIdOrRef(params.id);
    if (!listing || !isLive(listing)) return problem(404, "listing_not_found", "No such listing");
    const detail = publicDetail(state, listing);
    // legacyWeb=on: the pre-round-2 web reads `owner`, which §3.2 removes.
    // Only the id and display name, never the phone or email.
    if (state.scenarios.legacyWeb === "on") {
      const owner = state.userByKey(listing.ownerKey);
      detail.owner = { id: owner.id, fullName: sellerOf(state, listing).displayName, phone: null, email: null };
    }
    return ok(detail, PUBLIC(60));
  }, { group: "detail" });

  router.add("POST", "/api/v1/properties/:id/views", (ctx) => {
    const { params, state, headers, user, mode } = ctx;
    if (mode === "rate-limited") return problem(429, "rate_limited", "Too many views", {}, { "Retry-After": "60" });
    const listing = state.listingByIdOrRef(params.id);
    if (!listing || !isLive(listing)) return problem(404, "listing_not_found", "No such listing");
    const viewer = headers["x-viewer-id"] ?? null;
    let reason = null;
    if (BOT_PATTERN.test(headers["user-agent"] ?? "")) reason = "bot";
    else if (user && user.key === listing.ownerKey) reason = "own_listing";
    else if (viewer && state.seen.has(`view:${listing.id}:${viewer}`)) reason = "duplicate";
    if (!reason) {
      listing.viewCount += 1;
      if (viewer) state.seen.add(`view:${listing.id}:${viewer}`);
      const key = user?.key ?? `viewer:${viewer}`;
      const trail = (state.recentlyViewed.get(key) ?? []).filter((r) => r !== listing.ref);
      state.recentlyViewed.set(key, [listing.ref, ...trail].slice(0, 20));
    }
    state.record("view", { listingId: listing.id, ref: listing.ref, counted: !reason, reason });
    return empty(204);
  }, { group: "views" });

  router.add("GET", "/api/v1/properties/:id/viewer", (ctx) => {
    const { error, user } = requireUser(ctx);
    if (error) return error;
    const listing = ctx.state.listingByIdOrRef(ctx.params.id);
    if (!listing) return problem(404, "listing_not_found", "No such listing");
    return ok({ own: listing.ownerKey === user.key }, PRIVATE);
  }, { group: "viewer" });

  router.add("GET", "/api/v1/properties/:id/similar", ({ params, query, state }) => {
    // DEC-60: above 12 is capped at 12; below 1 or not a whole number is 400.
    const asked = Number(query.get("size") ?? 8);
    if (!Number.isInteger(asked) || asked < 1) return problem(400, "invalid_parameter", "size must be a whole number of at least 1");
    const size = Math.min(asked, 12);
    const v = state.listingByIdOrRef(params.id);
    if (!v || !isLive(v)) return ok([], PUBLIC(300));
    const similar = state.listings
      .filter((l) => isLive(l) && l.id !== v.id && l.citySlug === v.citySlug && l.listingType === v.listingType)
      .sort((a, b) =>
        Number(b.localitySlug === v.localitySlug) - Number(a.localitySlug === v.localitySlug) ||
        Number(b.propertyType === v.propertyType) - Number(a.propertyType === v.propertyType) ||
        Math.abs(a.price - v.price) - Math.abs(b.price - v.price) ||
        a.id.localeCompare(b.id))
      .slice(0, size);
    return ok(similar.map((l) => summary(state, l)), PUBLIC(300));
  }, { group: "similar" });

  // -- seller CRUD ------------------------------------------------------------
  const owned = (ctx) => {
    const { user, error } = requireUser(ctx);
    if (error) return { error };
    const listing = ctx.state.listingByIdOrRef(ctx.params.id);
    if (!listing) return { error: problem(404, "listing_not_found", "No such listing") };
    // PropertyService.requireCanManage: someone else's listing is 403, not 404 (the web says "That isn't your listing").
    if (listing.ownerKey !== user.key && user.role !== "ADMIN") return { error: problem(403, "forbidden", "You can only manage your own listings") };
    return { user, listing };
  };

  router.add("GET", "/api/v1/properties/:id/manage", (ctx) => {
    const { error, listing } = owned(ctx);
    return error ?? ok(ownerDetail(ctx.state, listing), PRIVATE);
  }, { group: "properties" });

  router.add("PUT", "/api/v1/properties/:id", (ctx) => {
    const { error, listing } = owned(ctx);
    return error ?? upsert(ctx, listing);
  }, { group: "properties" });

  router.add("PATCH", "/api/v1/properties/:id/status", (ctx) => {
    const { error, listing } = owned(ctx);
    if (error) return error;
    const status = ctx.body?.status;
    if (!["ACTIVE", "SOLD", "RENTED", "ARCHIVED", "DRAFT"].includes(status)) {
      return fieldErrors([{ field: "status", code: "invalid", message: "Unknown status" }]);
    }
    const now = isoNow();
    if (CLOSING.has(status)) {
      if (!["ACTIVE", "EXPIRED"].includes(listing.status)) return problem(409, "invalid_transition", `Cannot close a ${listing.status} listing`);
      listing.closedAt = now;
      listing.closedReason = (ctx.body.reason ?? status).slice(0, 32);
      releasePlacements(ctx.state, listing);
    } else if (status === "ACTIVE" && listing.status !== "ACTIVE") {
      // goLive (72eb323): a takedown or a review hold is the moderator's to lift; then the publish checks.
      if (listing.takedownReason) return problem(409, "conflict", "A moderator removed this listing. You can appeal the decision.");
      if (listing.status === "PENDING_REVIEW") {
        return problem(409, "conflict", "Visitors reported this listing, so it is hidden while our team reviews it. We will tell you the outcome.");
      }
      const refused = publishCheckErrors(ctx.state, listing);
      if (refused.length) return publishCheckProblem(refused);
      listing.publishedAt = listing.publishedAt ?? now;
      listing.closedAt = null;
      listing.closedReason = null;
    } else if (status === "ACTIVE") {
      listing.publishedAt = listing.publishedAt ?? now;
      listing.closedAt = null;
      listing.closedReason = null;
    }
    if (status === "DRAFT" && listing.status === "ACTIVE") releasePlacements(ctx.state, listing);
    const wentLive = status === "ACTIVE" && listing.status !== "ACTIVE";
    listing.status = status;
    listing.updatedAt = now;
    listing.version += 1;
    if (wentLive) alertInstantMatches(ctx.state, listing);
    return ok(ownerDetail(ctx.state, listing), PRIVATE);
  }, { group: "properties" });

  router.add("POST", "/api/v1/properties/:id/refresh", (ctx) => {
    const { error, listing } = owned(ctx);
    if (error) return error;
    if (listing.status !== "ACTIVE") return problem(409, "invalid_transition", "Only a live listing can be refreshed");
    const expires = new Date();
    expires.setUTCDate(expires.getUTCDate() + 90);
    listing.expiresAt = expires.toISOString();
    listing.updatedAt = isoNow();
    return ok(ownerDetail(ctx.state, listing), PRIVATE);
  }, { group: "properties" });

  router.add("POST", "/api/v1/properties/:id/repost", (ctx) => {
    const { error, listing } = owned(ctx);
    if (error) return error;
    if (listing.status !== "EXPIRED") return problem(409, "invalid_transition", "Only an expired listing can be reposted");
    listing.status = "ACTIVE";
    listing.closedAt = null;
    listing.updatedAt = isoNow();
    listing.version += 1;
    alertInstantMatches(ctx.state, listing);
    return ok(ownerDetail(ctx.state, listing), PRIVATE);
  }, { group: "properties" });

  router.add("GET", "/api/v1/properties/:id/quality", (ctx) => {
    const { error, listing } = owned(ctx);
    if (error) return error;
    const tips = [];
    if (listing.images.length < 5) tips.push({ code: "ADD_PHOTOS", advice: "Add at least 5 photos", points: 15 });
    if ((listing.description ?? "").length < 200) tips.push({ code: "LONGER_DESCRIPTION", advice: "Describe the home in at least 200 characters", points: 10 });
    if (!listing.carpetAreaSqft) tips.push({ code: "ADD_AREA", advice: "Add the carpet area", points: 5 });
    return ok({ score: 100 - tips.reduce((sum, t) => sum + t.points, 0), tips }, PRIVATE);
  }, { group: "properties" });

  router.add("DELETE", "/api/v1/properties/:id", (ctx) => {
    const { error, listing } = owned(ctx);
    if (error) return error;
    listing.status = "ARCHIVED";
    listing.closedAt = isoNow();
    listing.closedReason = (ctx.query.get("reason") ?? "ARCHIVED").slice(0, 32);
    listing.updatedAt = listing.closedAt;
    releasePlacements(ctx.state, listing);
    return empty(204);
  }, { group: "properties" });

  // -- report a listing (BE1-11, DEC-15) ---------------------------------------
  router.add("POST", "/api/v1/properties/:id/reports", (ctx) => {
    const { state, params, body, user, mode } = ctx;
    if (mode === "rate-limited") return problem(429, "rate_limited", "Too many reports", {}, { "Retry-After": "3600" });
    const listing = state.listingByIdOrRef(params.id);
    if (!listing || !isLive(listing)) return problem(404, "listing_not_found", "No such listing");
    const reason = body?.reason;
    const details = body?.details ?? null;
    const reporterId = body?.reporterId ?? null;
    const errors = [];
    if (!REPORT_REASONS.has(reason)) errors.push({ field: "reason", code: "invalid", message: "Choose a reason" });
    if (details !== null && (typeof details !== "string" || details.length > 500)) errors.push({ field: "details", code: "too_long", message: "At most 500 characters" });
    if (reporterId !== null && !UUID_PATTERN.test(reporterId)) errors.push({ field: "reporterId", code: "invalid", message: "Must be a UUID" });
    if (errors.length) return fieldErrors(errors);
    const weekAgo = Date.now() - 7 * 24 * 3600 * 1000;
    const duplicate = state.reports.some((r) => r.listingId === listing.id && Date.parse(r.at) > weekAgo &&
      ((user && r.userKey === user.key) || (reporterId && r.reporterId === reporterId)));
    if (duplicate) return problem(409, "already_reported", "You already reported this listing");
    const report = { id: newId("report"), listingId: listing.id, ref: listing.ref, reason, details, reporterId, userKey: user?.key ?? null,
      verifiedReporter: Boolean(user?.phoneVerified), at: new Date().toISOString(), status: "OPEN" };
    state.reports.push(report);
    state.record("report", { listingId: listing.id, ref: listing.ref, reason, signedIn: Boolean(user) });
    const verified = new Set(state.reports.filter((r) => r.listingId === listing.id && r.verifiedReporter && r.userKey && Date.parse(r.at) > weekAgo).map((r) => r.userKey));
    if (verified.size >= 3) {
      listing.status = "PENDING_REVIEW";
      listing.updatedAt = isoNow();
      pausePlacements(state, listing); // DEC-96: held, not released
    }
    return empty(202);
  }, { group: "reports" });
}

// -- create / update with the §3.2 validation ---------------------------------

function imageHostAllowed(ctx, url) {
  try {
    const host = new URL(url).host;
    const own = new URL(ctx.origin).host;
    return host === own || ctx.options.imageHosts.includes(new URL(url).hostname);
  } catch {
    return false;
  }
}

function upsert(ctx, existing) {
  const { user, error } = requireUser(ctx);
  if (error) return error;
  if (!isSeller(user) && user.role !== "ADMIN") return problem(403, "forbidden", "Only owners and agents can post");
  const { state, body } = ctx;
  if (!body || body.__invalidJson) return problem(400, "invalid_parameter", "Send a JSON body");
  const errors = [];
  const err = (field, code, message) => errors.push({ field, code, message });

  for (const field of ["title", "listingType", "propertyType", "price", "city"]) {
    if (body[field] === undefined || body[field] === null || body[field] === "") err(field, "required", "Required");
  }
  const cityFound = body.city ? findCity(body.city) : null;
  if (body.city && !cityFound) err("city", "unknown_city", "We are not in this city yet");
  const city = cityFound?.city ?? null;
  let locality = null;
  if (body.localityId) locality = LOCALITIES.find((l) => l.id === body.localityId) ?? null;
  if (!locality && body.localitySlug) locality = localityBySlug(body.localitySlug);
  if (locality && city && locality.citySlug !== city.slug) err("localityId", "locality_city_mismatch", "This locality is in another city");
  if (city && body.pincode && !city.pincodePrefixes.some((p) => String(body.pincode).startsWith(p))) {
    err("pincode", "pincode_city_mismatch", `This pincode is not in ${city.name}`);
  }
  const images = Array.isArray(body.images) ? body.images : [];
  if (images.length > ctx.options.maxImages) err("images", "too_many_images", `At most ${ctx.options.maxImages} photos`);
  const storedImages = [];
  images.slice(0, ctx.options.maxImages).forEach((img, i) => {
    const hasMedia = Boolean(img?.mediaId);
    const hasUrl = Boolean(img?.url);
    if (hasMedia === hasUrl) {
      err(`images[${i}]`, "invalid", "Give exactly one of mediaId and url");
      return;
    }
    if (hasUrl) {
      if (!imageHostAllowed(ctx, img.url)) err(`images[${i}].url`, "image_host_not_allowed", "Upload the photo instead of linking it");
      storedImages.push({ url: img.url, caption: img.caption ?? null, width: img.width ?? null, height: img.height ?? null, position: i, og: null });
      return;
    }
    const upload = state.uploads.get(img.mediaId);
    if (!upload || upload.ownerKey !== user.key) err(`images[${i}].mediaId`, "media_not_owned", "This photo is not yours");
    else if (upload.status !== "READY") err(`images[${i}].mediaId`, "media_not_ready", "This photo is still processing");
    else storedImages.push({ url: upload.image.url, caption: img.caption ?? null, width: upload.width, height: upload.height, position: i, og: upload.image.og });
  });
  const stateCode = city ? STATE_CODES[city.state] : null;
  if (body.listingType === "SALE" && body.possessionStatus === "UNDER_CONSTRUCTION" && stateCode &&
      ctx.options.reraRequiredStates.includes(stateCode) && !body.reraId) {
    err("reraId", "project_rera_required", "Projects under construction need their RERA registration number");
  }
  // BE1-20: `analytics.gaClientId` is read on create only, at most 64 characters; one not of GA's shape is dropped.
  const gaClientId = body.analytics?.gaClientId;
  if (gaClientId !== undefined && gaClientId !== null && (typeof gaClientId !== "string" || gaClientId.length > 64)) {
    err("analytics.gaClientId", "invalid", "size must be between 0 and 64");
  }
  if (errors.length) return fieldErrors(errors);

  // F-26 price outlier: a warning the seller confirms.
  const comparables = state.listings.filter((l) => isLive(l) && l.citySlug === city.slug && l.listingType === body.listingType &&
    l.propertyType === body.propertyType && (l.bedrooms ?? null) === (body.bedrooms ?? null) && l.id !== existing?.id);
  const confirmed = Array.isArray(body.confirmWarnings) && body.confirmWarnings.includes("PRICE_OUTLIER");
  const m = comparables.length >= 3 ? median(comparables.map((l) => l.price)) : null;
  if (m && !confirmed && (Number(body.price) > m * 2.5 || Number(body.price) < m * 0.4)) {
    return json(422, { type: "about:blank", title: "Unprocessable Entity", status: 422, code: "publish_warning",
      detail: "Check the price before publishing", warnings: [{ code: "PRICE_OUTLIER", median: m }] });
  }

  const now = isoNow();
  // The edit is worked on a copy: a refused publish check leaves the live listing as it was (F-26, "the whole
  // edit rolls back").
  const listing = existing ? { ...existing } : {
    id: newId("listing"), ref: newRef(), ownerKey: user.key, status: "ACTIVE", publishedAt: now, createdAt: now,
    closedAt: null, closedReason: null, takedownReason: null, viewCount: 0, version: 0,
  };
  const fields = ["title", "description", "listingType", "propertyType", "maintenanceMonthly", "securityDeposit", "priceNegotiable",
    "availableFrom", "bedrooms", "bathrooms", "balconies", "furnishing", "carpetAreaSqft", "builtUpAreaSqft", "floorNumber", "totalFloors",
    "ageYears", "facing", "possessionStatus", "tenantPreference", "reraId", "addressLine", "pincode", "latitude", "longitude"];
  for (const f of fields) listing[f] = body[f] ?? (existing ? existing[f] : null) ?? null;
  listing.price = Number(body.price);
  listing.amenities = Array.isArray(body.amenities) ? body.amenities : existing?.amenities ?? [];
  listing.possessionStatus = listing.possessionStatus ?? "READY_TO_MOVE";
  listing.priceNegotiable = Boolean(listing.priceNegotiable);
  listing.citySlug = city.slug;
  listing.localitySlug = locality?.slug ?? null;
  listing.localityUrlSlug = locality?.urlSlug ?? null;
  listing.latitude = listing.latitude ?? locality?.latitude ?? city.latitude;
  listing.longitude = listing.longitude ?? locality?.longitude ?? city.longitude;
  listing.addressVisibility = body.addressVisibility ?? existing?.addressVisibility ?? (user.role === "AGENT" ? "PUBLIC" : "PRIVATE");
  listing.contactPreference = body.contactPreference ?? existing?.contactPreference ?? "PHONE_AND_ENQUIRY";
  listing.conquestOptOut = body.conquestOptOut ?? existing?.conquestOptOut ?? false;
  listing.images = body.images ? storedImages : existing?.images ?? [];
  listing.slug = listingSlug(listing);
  listing.updatedAt = now;
  listing.version += 1;
  if (!listing.expiresAt) {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() + 90);
    listing.expiresAt = d.toISOString();
  }
  // The publish checks run on what goes live: a new listing (the mock lists it at once) and an edit of a live
  // one. A draft, a held or a taken-down listing may hold them until it is published or restored (DEC-99 a).
  if (listing.status === "ACTIVE") {
    const refused = publishCheckErrors(state, listing);
    if (refused.length) return publishCheckProblem(refused);
  }
  if (existing) {
    Object.assign(existing, listing);
  } else {
    listing.gaClientId = acceptableClientId(gaClientId);
    state.listings.push(listing);
    state.record("listing_created", { ref: listing.ref, id: listing.id, flagged: confirmed && Boolean(m), gaClientId: listing.gaClientId });
    alertInstantMatches(state, listing); // post-moderation (DEC-08): a new listing is live at once
  }
  if (!cityBySlug(listing.citySlug)) throw new Error("city vanished");
  return json(existing ? 200 : 201, ownerDetail(state, existing ?? listing), PRIVATE);
}
