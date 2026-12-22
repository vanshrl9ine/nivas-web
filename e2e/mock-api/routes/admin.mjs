// §3.13 moderation and reports admin (BE1-15, BE1-11), admin users (§3.7),
// admin placement cancel and the non-production job triggers (T-15, T-27).
// Every route: 401 anonymous, 403 for anyone but ADMIN.
import { cityBySlug } from "../data/places.mjs";
import { requireUser } from "../lib/auth.mjs";
import { PRIVATE, empty, fieldErrors, json, ok, problem } from "../lib/http.mjs";
import { isLive, sellerOf } from "../lib/project.mjs";
import { isoNow, newId } from "../lib/util.mjs";
import { deactivate } from "./auth.mjs";
import { publishCheckErrors, releasePlacements } from "./listings.mjs";
import { releasePlacement, resumePlacements } from "./billing.mjs";

const TAKEDOWN_REASONS = new Set(["FRAUD", "MISLEADING", "DUPLICATE", "PROHIBITED_CONTENT", "AGENT_AS_OWNER", "LEGAL_REQUEST", "OTHER"]);
const DAY_MS = 24 * 3600 * 1000;

export function register(router) {
  const admin = (ctx) => requireUser(ctx, ["ADMIN"]);
  const audit = (state, user, listing, action, reasonCode = null, note = null) =>
    state.moderation.audit.push({ id: newId("audit"), listingId: listing.id, at: isoNow(), adminId: user.id, action, reasonCode, note });
  const target = (ctx) => {
    const { user, error } = admin(ctx);
    if (error) return { error };
    const listing = ctx.state.listingByIdOrRef(ctx.params.id);
    return listing ? { user, listing } : { error: problem(404, "listing_not_found", "No such listing") };
  };

  // DEC-52 (g), fe2-to-qa2 FE2-11 #1: who the seller is, in the short public form.
  const sellerSummary = (state, l) => {
    const owner = state.userByKey(l.ownerKey);
    if (!owner) return null;
    const firstListedAt = state.listings.filter((x) => x.ownerKey === l.ownerKey && x.publishedAt).map((x) => x.publishedAt).sort()[0] ?? null;
    return { userId: owner.id, displayName: sellerOf(state, l).displayName, sellerType: sellerOf(state, l).type, joinedAt: owner.createdAt ?? null, firstListedAt };
  };

  router.add("GET", "/api/v1/admin/moderation/queue", (ctx) => {
    const { error } = admin(ctx);
    if (error) return error;
    const { state, query } = ctx;
    const type = query.get("type") ?? "REPORTS";
    if (!["REPORTS", "NEW_SELLERS", "AUTO_FLAGGED"].includes(type)) return problem(400, "invalid_parameter", "Unknown queue");
    let listings;
    if (type === "REPORTS") {
      listings = state.listings.filter((l) => state.reports.some((r) => r.listingId === l.id && r.status === "OPEN"));
    } else if (type === "NEW_SELLERS") {
      listings = state.listings.filter((l) => isLive(l) && Date.now() - Date.parse(l.createdAt) < 2 * DAY_MS);
    } else {
      listings = state.listings.filter((l) => l.flags?.length || l.status === "PENDING_REVIEW");
    }
    const items = listings.map((l) => {
      const open = state.reports.filter((r) => r.listingId === l.id && r.status === "OPEN");
      const reasons = new Map();
      for (const r of open) reasons.set(r.reason, (reasons.get(r.reason) ?? 0) + 1);
      const oldest = open.map((r) => r.at).sort()[0] ?? null;
      const acknowledgedAt = state.moderation.acknowledged.get(l.id) ?? null;
      return {
        listing: { id: l.id, ref: l.ref, title: l.title, status: l.status, city: cityBySlug(l.citySlug).name },
        seller: sellerSummary(state, l),
        openReports: open.length,
        reasons: [...reasons.entries()].map(([reason, count]) => ({ reason, count })),
        oldestReportAt: oldest,
        acknowledgedAt,
        overdue: Boolean(oldest && !acknowledgedAt && Date.now() - Date.parse(oldest) > DAY_MS),
        flags: l.flags ?? (l.status === "PENDING_REVIEW" ? [{ code: "AUTO_HIDDEN", detail: "Hidden after reports from verified users" }] : []),
        dueBy: oldest ? { ack24h: new Date(Date.parse(oldest) + DAY_MS).toISOString(), resolve15d: new Date(Date.parse(oldest) + 15 * DAY_MS).toISOString() } : null,
      };
    });
    const pageIndex = Math.max(0, Number(query.get("page") ?? 0) || 0);
    return ok({ content: items.slice(pageIndex * 20, pageIndex * 20 + 20), page: pageIndex, size: 20, totalElements: items.length,
      totalPages: Math.ceil(items.length / 20), hasNext: (pageIndex + 1) * 20 < items.length }, PRIVATE);
  }, { group: "moderation" });

  router.add("GET", "/api/v1/admin/listing-reports", (ctx) => {
    const { error } = admin(ctx);
    if (error) return error;
    const status = ctx.query.get("status");
    const rows = ctx.state.reports.filter((r) => !status || r.status === status)
      .map(({ id, listingId, ref, reason, details, at, status: s, userKey }) => ({ id, listingId, ref, reason, details, createdAt: at, status: s, signedIn: Boolean(userKey) }));
    return ok({ content: rows, page: 0, size: rows.length, totalElements: rows.length, totalPages: 1, hasNext: false }, PRIVATE);
  }, { group: "moderation" });

  router.add("POST", "/api/v1/admin/listings/jobs/expiry/run", (ctx) => {
    const { error } = admin(ctx);
    if (error) return error;
    if (ctx.options.production) return problem(404, "not_found", "Not available");
    const now = Date.now();
    for (const l of ctx.state.listings) {
      if (l.status === "ACTIVE" && l.expiresAt && Date.parse(l.expiresAt) < now) {
        l.status = "EXPIRED";
        l.closedAt = isoNow();
        releasePlacements(ctx.state, l);
      }
    }
    return empty(202);
  }, { group: "moderation" });

  router.add("POST", "/api/v1/admin/listings/:id/acknowledge", (ctx) => {
    const { user, listing, error } = target(ctx);
    if (error) return error;
    ctx.state.moderation.acknowledged.set(listing.id, isoNow());
    audit(ctx.state, user, listing, "ACKNOWLEDGE");
    return empty(204);
  }, { group: "moderation" });

  router.add("POST", "/api/v1/admin/listings/:id/takedown", (ctx) => {
    const { user, listing, error } = target(ctx);
    if (error) return error;
    const { reasonCode, note } = ctx.body ?? {};
    if (!TAKEDOWN_REASONS.has(reasonCode)) return fieldErrors([{ field: "reasonCode", code: "invalid", message: "Choose a reason" }]);
    if (!listing.takedownReason) {
      // What a restore goes back to (B1-W2-9): a held listing was live before its reports.
      listing.takenDownFrom = listing.status === "PENDING_REVIEW" ? "ACTIVE" : listing.status;
      listing.takenDownClosedReason = listing.closedReason;
    }
    listing.status = "ARCHIVED";
    listing.takedownReason = reasonCode;
    listing.updatedAt = isoNow();
    listing.closedAt = listing.closedAt ?? listing.updatedAt;
    listing.closedReason = "TAKEDOWN";
    listing.publishedAt = listing.publishedAt ?? listing.closedAt;
    releasePlacements(ctx.state, listing);
    for (const r of ctx.state.reports) if (r.listingId === listing.id && r.status === "OPEN") r.status = "ACTIONED";
    audit(ctx.state, user, listing, "TAKEDOWN", reasonCode, note ?? null);
    return ok({ id: listing.id, ref: listing.ref, status: listing.status, takedownReason: reasonCode, closedAt: listing.closedAt }, PRIVATE);
  }, { group: "moderation" });

  /** What the listing was before its takedown (a sold home comes back as sold), or live after a hold. */
  const statusOnRestore = (listing) => (listing.takedownReason && listing.takenDownFrom) || "ACTIVE";

  // A moderator putting a listing back live (restore, or dismissing the reports that held it) re-runs the
  // publish checks: its seller may have edited it meanwhile (B1-W3-1, DEC-99 a). A refusal is 409
  // publish_check_failed with the checks in `errors`, and nothing changes (RestoreBlocked at 72eb323).
  const restoreBlocked = (state, listing) => {
    if (statusOnRestore(listing) !== "ACTIVE") return null;
    const errors = publishCheckErrors(state, listing);
    return errors.length
      ? problem(409, "publish_check_failed", "This listing fails a publish check and stays off the site until its seller fixes it", { errors })
      : null;
  };
  const putBack = (state, listing) => {
    const held = listing.status === "PENDING_REVIEW";
    listing.status = statusOnRestore(listing);
    const closed = ["SOLD", "RENTED", "EXPIRED", "ARCHIVED"].includes(listing.status);
    listing.closedAt = closed ? listing.closedAt : null;
    listing.closedReason = closed ? listing.takenDownClosedReason : null;
    listing.takedownReason = null;
    listing.updatedAt = isoNow();
    if (held) resumePlacements(state, listing); // DEC-96 (d): REVIEW_HOLD credit for the held days
  };

  router.add("POST", "/api/v1/admin/listings/:id/restore", (ctx) => {
    const { user, listing, error } = target(ctx);
    if (error) return error;
    if (!listing.takedownReason && listing.status !== "PENDING_REVIEW") return problem(409, "conflict", "This listing was not taken down or held for review");
    const blocked = restoreBlocked(ctx.state, listing);
    if (blocked) return blocked;
    putBack(ctx.state, listing);
    // Restoring means the reports were not founded: left open, one more report would hide it again.
    for (const r of ctx.state.reports) if (r.listingId === listing.id && r.status === "OPEN") r.status = "DISMISSED";
    audit(ctx.state, user, listing, "RESTORE");
    return ok({ id: listing.id, ref: listing.ref, status: listing.status }, PRIVATE);
  }, { group: "moderation" });

  router.add("POST", "/api/v1/admin/listings/:id/reports/dismiss", (ctx) => {
    const { user, listing, error } = target(ctx);
    if (error) return error;
    // A listing the reports held goes back live (review B1-W2-5), so it must pass the checks first.
    const held = listing.status === "PENDING_REVIEW";
    if (held) {
      const blocked = restoreBlocked(ctx.state, listing);
      if (blocked) return blocked;
    }
    for (const r of ctx.state.reports) if (r.listingId === listing.id && r.status === "OPEN") r.status = "DISMISSED";
    audit(ctx.state, user, listing, "DISMISS", null, ctx.body?.note ?? null);
    if (held) {
      putBack(ctx.state, listing);
      audit(ctx.state, user, listing, "RESTORE");
    }
    return empty(204);
  }, { group: "moderation" });

  router.add("GET", "/api/v1/admin/moderation/audit", (ctx) => {
    const { error } = admin(ctx);
    if (error) return error;
    const id = ctx.query.get("listingId");
    const listing = id ? ctx.state.listingByIdOrRef(id) : null;
    const rows = ctx.state.moderation.audit.filter((a) => !id || a.listingId === listing?.id)
      .map(({ at, adminId, action, reasonCode, note }) => ({ at, adminId, action, reasonCode, note }));
    return ok(rows, PRIVATE);
  }, { group: "moderation" });

  // -- users (BE3-04, BE3-12) ----------------------------------------------------
  router.add("POST", "/api/v1/admin/users/:id/deactivate", (ctx) => {
    const { error } = admin(ctx);
    if (error) return error;
    const user = ctx.state.userById(ctx.params.id);
    if (!user) return problem(404, "user_not_found", "No such user");
    deactivate(ctx.state, user);
    return empty(204);
  }, { group: "adminUsers" });

  router.add("POST", "/api/v1/admin/users/:id/seller-type", (ctx) => {
    const { error } = admin(ctx);
    if (error) return error;
    const user = ctx.state.userById(ctx.params.id);
    if (!user) return problem(404, "user_not_found", "No such user");
    const { sellerType, reason } = ctx.body ?? {};
    if (!["OWNER", "AGENT"].includes(sellerType) || !reason) return fieldErrors([{ field: "sellerType", code: "invalid", message: "OWNER or AGENT, with a reason" }]);
    user.sellerType = sellerType;
    user.role = sellerType;
    return ok({ id: user.id, sellerType, role: user.role }, PRIVATE);
  }, { group: "adminUsers" });

  // -- placements and jobs ---------------------------------------------------------
  router.add("POST", "/api/v1/admin/placements/:id/cancel", (ctx) => {
    const { error } = admin(ctx);
    if (error) return error;
    // DEC-92 (f), DEC-100 (b): {"reason": "…"} is required, 1 to 500 characters. No body is 400 malformed_body;
    // {} or a blank reason is 400 validation_failed (bean validation, before the placement is looked up).
    if (!ctx.body || ctx.body.__invalidJson) return problem(400, "malformed_body", "The request body could not be read");
    const reason = ctx.body.reason;
    if (typeof reason !== "string" || reason.trim() === "" || reason.length > 500) {
      return problem(400, "validation_failed", "Request validation failed",
        { errors: [{ field: "reason", message: typeof reason === "string" && reason.length > 500 ? "size must be between 0 and 500" : "must not be blank" }] });
    }
    const placement = ctx.state.placementById(ctx.params.id);
    if (!placement) return problem(404, "placement_not_found", "No such placement");
    const released = placement.status === "LIVE" ? releasePlacement(ctx.state, placement, "ADMIN_CANCELLED") : null;
    ctx.state.record("placement-cancel", { placementId: placement.placementId, reason: reason.trim(), creditNote: released?.number ?? null });
    return empty(204);
  }, { group: "placements" });

  router.add("POST", "/api/v1/admin/billing/jobs/:job/run", (ctx) => {
    const { error } = admin(ctx);
    if (error) return error;
    if (ctx.options.production || !["plan-expiry", "order-expiry"].includes(ctx.params.job)) return problem(404, "not_found", "Not available");
    if (ctx.params.job === "order-expiry") {
      // BillingJob: {job, expired} with the number of pending orders this run expired.
      let expired = 0;
      for (const o of ctx.state.orders) {
        if (o.status === "PENDING" && Date.parse(o.expiresAt) < Date.now()) {
          o.status = "EXPIRED";
          o.failureReason = o.failureReason ?? "order_expired";
          expired += 1;
        }
      }
      return json(202, { job: "order-expiry", expired });
    }
    return empty(202);
  }, { group: "billingAdmin" });

  router.add("POST", "/api/v1/analytics/admin/jobs/weekly-digest/run", (ctx) => {
    const { error } = admin(ctx);
    if (error) return error;
    if (ctx.options.production) return problem(404, "not_found", "Not available");
    ctx.state.record("job", { job: "weekly-digest" });
    return empty(202);
  }, { group: "analyticsAdmin" });

  router.add("POST", "/api/v1/admin/alerts/run", (ctx) => {
    const { error } = admin(ctx);
    if (error) return error;
    if (ctx.options.production) return problem(404, "not_found", "Not available");
    const frequency = ctx.query.get("frequency");
    if (!["INSTANT", "DAILY", "WEEKLY"].includes(frequency)) return problem(400, "invalid_parameter", "frequency must be INSTANT, DAILY or WEEKLY");
    ctx.state.record("job", { job: "alerts", frequency });
    return json(202, {});
  }, { group: "alertsAdmin" });
}
