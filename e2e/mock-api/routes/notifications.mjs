// §3.16 notifications: the inbox with the F-07 sponsored block, preferences,
// category unsubscribe, and the provider callbacks (accepted and recorded).
import { cityBySlug, localityBySlug } from "../data/places.mjs";
import { requireUser } from "../lib/auth.mjs";
import { PRIVATE, empty, json, ok, problem } from "../lib/http.mjs";
import { isLive, paginate } from "../lib/project.mjs";
import { isoNow, verifyToken } from "../lib/util.mjs";
import { promotedItem } from "./search.mjs";

function itemView(state, n) {
  let promotion = null;
  if (n.promotion) {
    const placement = state.placements.find((p) => p.key === n.promotion.placementKey);
    const listing = state.listingByRef(n.promotion.listingRef);
    if (placement && placement.status === "LIVE" && listing && isLive(listing)) {
      const served = promotedItem(state, placement, listing, 1, "INAPP");
      promotion = {
        surface: "ALERT_EMAIL", creativeSlot: n.promotion.creativeSlot, impressionToken: served.impressionToken, placementId: placement.placementId,
        listing: { id: listing.id, ref: listing.ref, slug: listing.slug, title: listing.title, price: listing.price, bedrooms: listing.bedrooms,
          localityName: localityBySlug(listing.localitySlug)?.name ?? null, city: cityBySlug(listing.citySlug).name, coverImageUrl: listing.images[0]?.url ?? null },
      };
    }
  }
  const { id, template, title, body, link, createdAt, readAt } = n;
  // `promotion` is optional (§3.16): left out when there is no sponsored block.
  return { id, template, title, body, link, createdAt, readAt, ...(promotion ? { promotion } : {}) };
}

const prefsOf = (state, userKey) => {
  if (!state.preferences.has(userKey)) state.preferences.set(userKey, state.defaultPreferences());
  return state.preferences.get(userKey);
};

export function register(router) {
  router.add("GET", "/api/v1/notifications", (ctx) => {
    const { user, error } = requireUser(ctx);
    if (error) return error;
    const mine = ctx.state.notifications.filter((n) => n.userKey === user.key)
      .sort((a, b) => Number(a.readAt !== null) - Number(b.readAt !== null) || b.createdAt.localeCompare(a.createdAt));
    return ok(paginate(mine.map((n) => itemView(ctx.state, n)), ctx.query), PRIVATE);
  }, { group: "notifications" });

  router.add("GET", "/api/v1/notifications/unread-count", (ctx) => {
    const { user, error } = requireUser(ctx);
    if (error) return error;
    return ok({ count: ctx.state.notifications.filter((n) => n.userKey === user.key && !n.readAt).length }, PRIVATE);
  }, { group: "notifications" });

  router.add("POST", "/api/v1/notifications/read-all", (ctx) => {
    const { user, error } = requireUser(ctx);
    if (error) return error;
    let updated = 0;
    for (const n of ctx.state.notifications) if (n.userKey === user.key && !n.readAt) { n.readAt = isoNow(); updated += 1; }
    return ok({ updated }, PRIVATE);
  }, { group: "notifications" });

  router.add("GET", "/api/v1/notifications/preferences", (ctx) => {
    const { user, error } = requireUser(ctx);
    if (error) return error;
    return ok(prefsOf(ctx.state, user.key), PRIVATE);
  }, { group: "preferences" });

  router.add("PUT", "/api/v1/notifications/preferences", (ctx) => {
    const { user, error } = requireUser(ctx);
    if (error) return error;
    const prefs = prefsOf(ctx.state, user.key);
    if (!Array.isArray(ctx.body?.categories)) return problem(400, "invalid_parameter", "categories is required");
    for (const incoming of ctx.body.categories) {
      const current = prefs.categories.find((c) => c.key === incoming?.key);
      if (!current || current.locked) continue;
      for (const channel of ["email", "inApp", "sms", "whatsapp"]) {
        if (typeof incoming[channel] === "boolean" && current[channel] !== null) current[channel] = incoming[channel];
      }
      if (incoming.whatsapp === true) current.whatsappOptInAt = current.whatsappOptInAt ?? isoNow();
    }
    ctx.state.record("preferences", { userKey: user.key });
    return ok(prefs, PRIVATE);
  }, { group: "preferences" });

  router.add("POST", "/api/v1/notifications/preferences/unsubscribe", ({ body, query, state }) => {
    const claims = verifyToken("unsub", body?.token ?? query.get("t"));
    const user = claims?.uid ? state.userById(claims.uid) : null;
    if (!user || !claims.cat) return problem(400, "invalid_token", "This link is invalid or has expired");
    const category = prefsOf(state, user.key).categories.find((c) => c.key === claims.cat);
    if (category && !category.locked) category.email = false;
    state.record("unsubscribe", { scope: `CATEGORY:${claims.cat}` });
    return empty(204);
  }, { group: "preferences" });

  router.add("POST", "/api/v1/notifications/sms/status", ({ query, state }) => {
    state.record("sms-status", { validToken: Boolean(verifyToken("smscb", query.get("t"))) });
    return empty(204);
  }, { group: "providerCallbacks" });

  router.add("POST", "/api/v1/notifications/whatsapp/webhook", ({ headers, state }) => {
    if (!headers["x-hub-signature-256"]) return problem(401, "invalid_signature", "Missing signature");
    state.record("whatsapp-webhook", {});
    return json(200, {});
  }, { group: "providerCallbacks" });

  router.add("POST", "/api/v1/notifications/:id/read", (ctx) => {
    const { user, error } = requireUser(ctx);
    if (error) return error;
    const n = ctx.state.notifications.find((x) => x.id === ctx.params.id && x.userKey === user.key);
    if (!n) return problem(404, "notification_not_found", "No such notification");
    n.readAt = n.readAt ?? isoNow();
    return empty(204);
  }, { group: "notifications" });
}
