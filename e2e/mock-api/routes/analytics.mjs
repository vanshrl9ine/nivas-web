// §3.11 promotion counting: the impression/click beacon and the /r/ click
// intake, both recorded for tests (GET /__recorded?kind=promotion-event,
// promotion-click). Plus the seller analytics overview the dashboard reads.
import { requireUser } from "../lib/auth.mjs";
import { PRIVATE, empty, ok, problem } from "../lib/http.mjs";
import { isLive } from "../lib/project.mjs";
import { UUID_V4_PATTERN, istDay, verifyToken } from "../lib/util.mjs";
import { BOT_PATTERN } from "./listings.mjs";

/** +1 on placement_daily(placement, IST day, channel). */
export function bump(state, placementId, channel, field) {
  const key = `${placementId}|${istDay()}|${channel}`;
  const row = state.counts.get(key) ?? { placementId, day: istDay(), channel, impressions: 0, clicks: 0, leads: 0 };
  row[field] += 1;
  state.counts.set(key, row);
}

/**
 * Attributes a lead or reveal to a placement (§3.11 "Lead attribution", DEC-44 c, DEC-59): only when the
 * token's latest recorded click (beacon CLICK or /r/ intake) is within the 24 h before the lead, whatever
 * the token's own lifetime (INAPP and EMAIL tokens last 30 days).
 */
export function attributeLead(state, token, listingId) {
  const claims = verifyToken("promo", token);
  const clickedAt = state.clicks.get(token);
  if (!claims || claims.l !== listingId || !clickedAt || Date.now() - clickedAt > 24 * 3600 * 1000) return false;
  bump(state, claims.p, claims.c, "leads");
  return true;
}

const ipBuckets = new Map();
function overIpLimit(ip, events, limit) {
  const minute = Math.floor(Date.now() / 60000);
  const bucket = ipBuckets.get(ip);
  const current = bucket && bucket.minute === minute ? bucket : { minute, count: 0 };
  current.count += events;
  ipBuckets.set(ip, current);
  return current.count > limit;
}

export function register(router) {
  router.add("POST", "/api/v1/analytics/promotion-events", (ctx) => {
    const { body, state, headers, user, req, options } = ctx;
    if (!body || !UUID_V4_PATTERN.test(body.pageViewId ?? "") || !Array.isArray(body.events) || body.events.length < 1 || body.events.length > 10) {
      return problem(400, "invalid_parameter", "pageViewId (UUID v4) and 1 to 10 events are required");
    }
    const verified = [];
    for (const event of body.events) {
      if (!["IMPRESSION", "CLICK"].includes(event?.type)) return problem(400, "invalid_parameter", "type must be IMPRESSION or CLICK");
      const claims = verifyToken("promo", event.token);
      if (!claims) return problem(400, "invalid_token", "A token was forged, expired or for another purpose");
      verified.push({ event, claims });
    }
    let dropReason = null;
    if (BOT_PATTERN.test(headers["user-agent"] ?? "")) dropReason = "bot";
    else if (overIpLimit(req.socket.remoteAddress ?? "?", verified.length, options.beaconPerMinute)) dropReason = "rate_limited";
    for (const { event, claims } of verified) {
      const listing = state.listingById(claims.l);
      let reason = dropReason;
      if (!reason && user && listing && listing.ownerKey === user.key) reason = "self_view";
      if (!reason && event.type === "CLICK" && (!listing || !isLive(listing))) reason = "listing_not_active";
      const dedupeKey = `${body.pageViewId}|${claims.p}|${claims.n}|${event.type}`;
      if (!reason && state.seen.has(dedupeKey)) reason = "duplicate";
      if (!reason) {
        state.seen.add(dedupeKey);
        bump(state, claims.p, claims.c, event.type === "CLICK" ? "clicks" : "impressions");
        if (event.type === "CLICK") state.clicks.set(event.token, Date.now());
      }
      state.record("promotion-event", {
        pageViewId: body.pageViewId, type: event.type, placementId: claims.p, surface: claims.s, listingId: claims.l,
        scopeKey: claims.k, position: claims.n, channel: claims.c, counted: !reason, reason,
      });
    }
    return empty(202);
  }, { group: "beacon" });

  router.add("POST", "/api/v1/analytics/promotion-clicks", (ctx) => {
    const { body, state, edgeKey } = ctx;
    // Edge-only at the gateway (§3.11): without the right X-Nivas-Edge-Key → 401.
    if (edgeKey === "absent" || edgeKey === "wrong") {
      state.record("promotion-click", { valid: null, edgeKey });
      return problem(401, "unauthenticated", "The edge key is missing or wrong");
    }
    const claims = verifyToken("promo", body?.token);
    if (!claims) {
      state.record("promotion-click", { valid: false, edgeKey });
      return problem(400, "invalid_token", "Invalid or expired token");
    }
    const listing = state.listingById(claims.l);
    const live = listing && isLive(listing);
    const tenMinutesAgo = Date.now() - 10 * 60 * 1000;
    let reason = null;
    if (BOT_PATTERN.test(body.userAgent ?? "")) reason = "bot";
    else if ((body.method ?? "GET").toUpperCase() === "HEAD") reason = "head";
    else if (!live) reason = "listing_not_active";
    else if ((state.clicks.get(body.token) ?? 0) > tenMinutesAgo) reason = "duplicate";
    if (!reason) {
      state.clicks.set(body.token, Date.now());
      bump(state, claims.p, claims.c, "clicks");
    }
    state.record("promotion-click", { valid: true, placementId: claims.p, surface: claims.s, listingId: claims.l, channel: claims.c, counted: !reason, reason, edgeKey });
    const citySlug = listing?.citySlug ?? (claims.k && !claims.k.includes("-") ? claims.k : null);
    return ok(live ? { state: "LIVE", ref: listing.ref, slug: listing.slug, citySlug: listing.citySlug } : { state: "GONE", citySlug }, PRIVATE);
  }, { group: "clicks" });

  router.add("GET", "/api/v1/analytics/overview", (ctx) => {
    const { user, error } = requireUser(ctx, ["OWNER", "AGENT", "ADMIN"]);
    if (error) return error;
    const { state } = ctx;
    const days = Math.min(365, Number(ctx.query.get("days") ?? 30) || 30);
    const mine = state.listings.filter((l) => l.ownerKey === user.key);
    const leads = state.leads.filter((lead) => mine.some((l) => l.id === lead.propertyId));
    const perf = (l) => {
      const n = leads.filter((lead) => lead.propertyId === l.id).length;
      return { propertyId: l.id, title: l.title, status: l.status, city: l.citySlug, price: l.price, views: l.viewCount, leads: n,
        conversionPer100Views: l.viewCount ? Math.round((n / l.viewCount) * 1000) / 10 : null, verified: false };
    };
    const totalViews = mine.reduce((sum, l) => sum + l.viewCount, 0);
    const today = istDay();
    const viewSeries = Array.from({ length: Math.min(days, 30) }, (_, i) => {
      const d = new Date(`${today}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() - (Math.min(days, 30) - 1 - i));
      return { day: d.toISOString().slice(0, 10), views: i % 5, leads: i % 9 === 0 ? 1 : 0 };
    });
    return ok({
      activeListings: mine.filter((l) => l.status === "ACTIVE").length,
      draftListings: mine.filter((l) => l.status === "DRAFT").length,
      totalViews, viewsInPeriod: totalViews, viewsInPreviousPeriod: Math.round(totalViews * 0.8),
      viewsChangePercent: totalViews ? 25 : null, leadsInPeriod: leads.length, leadsInPreviousPeriod: Math.max(0, leads.length - 1),
      leadsChangePercent: leads.length > 1 ? Math.round((1 / (leads.length - 1)) * 100) : null,
      conversionPer100Views: totalViews ? Math.round((leads.length / totalViews) * 1000) / 10 : null,
      viewSeries,
      topListings: mine.filter((l) => l.status === "ACTIVE").sort((a, b) => b.viewCount - a.viewCount).slice(0, 5).map(perf),
      needsAttention: mine.filter((l) => l.status === "ACTIVE" && l.viewCount < 10).slice(0, 5).map(perf),
    }, PRIVATE);
  }, { group: "analytics" });
}
