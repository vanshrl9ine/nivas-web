// §3.5 contact reveal, §3.6 enquiries (verified enquiries, counts, my
// enquiries) and the seller's lead CRM. Scenario switches: `reveal=unavailable`
// (503), `reveal=rate-limited` (429), `leadOtp=required` (F-28 on),
// `sms=unavailable` (503 sms_unavailable on every OTP send).
import { createHash } from "node:crypto";
import { MOCK_OTP_CODE } from "../data/users.mjs";
import { isSeller, requireUser } from "../lib/auth.mjs";
import { PRIVATE, fieldErrors, json, ok, problem, raw, scenarioFor } from "../lib/http.mjs";
import { isLive, paginate, sellerOf } from "../lib/project.mjs";
import { cityBySlug, localityBySlug } from "../data/places.mjs";
import { isoNow, newId, signToken, verifyToken } from "../lib/util.mjs";
import { attributeLead } from "./analytics.mjs";

const PHONE = /^(\+91)?[6-9]\d{9}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const normalisePhone = (p) => {
  const digits = String(p ?? "").replace(/[\s-]/g, "");
  return digits.startsWith("+91") ? digits : `+91${digits}`;
};
const phoneHash = (p) => createHash("sha256").update(normalisePhone(p)).digest("hex").slice(0, 32);
const displayPhone = (p) => `${p.slice(0, 3)} ${p.slice(3, 8)} ${p.slice(8)}`;

export function smsUnavailable(ctx) {
  return scenarioFor(ctx.state, "sms", ctx.path + ctx.url.search) === "unavailable";
}

function leadView(lead) {
  return {
    id: lead.id, propertyId: lead.propertyId, propertyTitle: lead.propertyTitle, name: lead.name, email: lead.email, phone: lead.phone,
    message: lead.message, status: lead.status, source: lead.source, phoneVerified: lead.phoneVerified, createdAt: lead.createdAt,
    firstRespondedAt: lead.firstRespondedAt, followUpAt: lead.followUpAt,
  };
}

export function register(router) {
  router.add("POST", "/api/v1/properties/:id/contact-reveal", (ctx) => {
    const { state, params, mode } = ctx;
    const { user, error } = requireUser(ctx);
    if (error) return error;
    if (mode === "unavailable") return problem(503, "temporarily_unavailable", "Try again in a minute");
    const listing = state.listingByIdOrRef(params.id);
    if (!listing || !isLive(listing)) return problem(404, "listing_not_found", "No such listing");
    if (listing.ownerKey === user.key) return problem(409, "own_listing", "This is your listing");
    if (listing.contactPreference === "ENQUIRY_ONLY") return problem(403, "seller_enquiries_only", "This seller takes enquiries only");
    if (!user.phoneVerified) return problem(403, "phone_verification_required", "Verify your phone number first");
    // DEC-64: only a seller's current OTP-verified number is ever shown (also on a repeat reveal); a seller
    // with no phone or an unverified one is answered like an enquiries-only seller: no quota, no lead.
    const sellerAccount = state.userByKey(listing.ownerKey);
    if (!sellerAccount?.phone || !sellerAccount.phoneVerified) {
      return problem(403, "seller_enquiries_only", "This seller's number isn't available; send an enquiry");
    }
    const monthAgo = Date.now() - 30 * 24 * 3600 * 1000;
    const repeat = state.reveals.find((r) => r.userKey === user.key && r.listingId === listing.id && Date.parse(r.at) > monthAgo);
    if (!repeat) {
      const hourAgo = Date.now() - 3600 * 1000;
      const lastHour = state.reveals.filter((r) => r.userKey === user.key && Date.parse(r.at) > hourAgo).length;
      if (mode === "rate-limited" || lastHour >= 10) return problem(429, "rate_limited", "Too many numbers revealed", {}, { "Retry-After": "1800" });
      state.reveals.push({ userKey: user.key, listingId: listing.id, at: new Date().toISOString() });
      const promoted = ctx.body?.promotionToken ? attributeLead(state, ctx.body.promotionToken, listing.id) : false;
      state.leads.push({
        id: newId("lead"), propertyId: listing.id, propertyTitle: listing.title, name: user.fullName ?? "Nivas user", email: user.email ?? "",
        phone: user.phone, message: null, status: "NEW", source: "CONTACT_REVEAL", phoneVerified: true,
        promotionToken: ctx.body?.promotionToken ?? null, seekerKey: user.key, createdAt: isoNow(), firstRespondedAt: null, followUpAt: null, notes: [],
        revealedPhone: state.userByKey(listing.ownerKey).phone,
      });
      state.record("reveal", { listingId: listing.id, ref: listing.ref, promoted, withToken: Boolean(ctx.body?.promotionToken) });
    }
    const owner = state.userByKey(listing.ownerKey);
    const seller = sellerOf(state, listing);
    return ok({
      phone: owner.phone,
      displayPhone: displayPhone(owner.phone),
      whatsappUrl: `https://wa.me/${owner.phone.replace("+", "")}`,
      seller: { displayName: seller.displayName, type: seller.type },
      address: listing.addressVisibility === "PRIVATE" ? { line: listing.addressLine, pincode: listing.pincode } : null,
      revealedAt: isoNow(),
    }, PRIVATE);
  }, { group: "reveal" });

  router.add("POST", "/api/v1/properties/:id/leads/otp", (ctx) => {
    const { state, params, body } = ctx;
    if (smsUnavailable(ctx)) return problem(503, "sms_unavailable", "We can't send text messages right now");
    const listing = state.listingByIdOrRef(params.id);
    if (!listing || !isLive(listing)) return problem(404, "listing_not_found", "No such listing");
    if (!PHONE.test(String(body?.phone ?? "").replace(/[\s-]/g, ""))) return fieldErrors([{ field: "phone", code: "invalid", message: "Enter a 10-digit mobile number" }]);
    const phone = normalisePhone(body.phone);
    const hourAgo = Date.now() - 3600 * 1000;
    if (state.otpRequests.filter((r) => r.phone === phone && r.purpose === "LEAD_CONTACT" && Date.parse(r.at) > hourAgo).length >= 3) {
      return problem(429, "rate_limited", "Too many codes", {}, { "Retry-After": "3600" });
    }
    state.otpRequests.push({ phone, purpose: "LEAD_CONTACT", at: new Date().toISOString() });
    state.record("otp", { purpose: "LEAD_CONTACT", channel: "SMS" });
    return json(202, { resendAfterSeconds: 30 });
  }, { group: "leadOtp" });

  router.add("POST", "/api/v1/properties/:id/leads", (ctx) => {
    const { state, params, body, user } = ctx;
    const listing = state.listingByIdOrRef(params.id);
    if (!listing || !isLive(listing)) return problem(404, "listing_not_found", "No such listing");
    const errors = [];
    if (!body?.name || String(body.name).trim().length < 2) errors.push({ field: "name", code: "required", message: "Enter your name" });
    if (!EMAIL.test(String(body?.email ?? ""))) errors.push({ field: "email", code: "invalid", message: "Enter a valid email" });
    if (!PHONE.test(String(body?.phone ?? "").replace(/[\s-]/g, ""))) errors.push({ field: "phone", code: "invalid", message: "Enter a 10-digit mobile number" });
    if (body?.message && String(body.message).length > 1000) errors.push({ field: "message", code: "too_long", message: "At most 1000 characters" });
    if (errors.length) return fieldErrors(errors);
    const phone = normalisePhone(body.phone);
    let phoneVerified = Boolean(user?.phoneVerified && user.phone === phone);
    let verificationToken = null;
    const otpOk = body.otpCode === MOCK_OTP_CODE && state.otpRequests.some((r) => r.phone === phone && r.purpose === "LEAD_CONTACT");
    const tokenOk = verifyToken("leadverify", body.verificationToken)?.ph === phoneHash(phone);
    if (otpOk || tokenOk) phoneVerified = true;
    if (otpOk) verificationToken = signToken("leadverify", { ph: phoneHash(phone) }, 30 * 24 * 3600);
    if (scenarioFor(state, "leadOtp", ctx.path) === "required" && !user && !otpOk && !tokenOk) {
      return problem(400, body.otpCode ? "invalid_code" : "otp_required", "Verify your phone number to send this enquiry");
    }
    const dayAgo = Date.now() - 24 * 3600 * 1000;
    const existing = state.leads.find((l) => l.propertyId === listing.id && Date.parse(l.createdAt) > dayAgo &&
      (l.phone === phone || (l.email && l.email === body.email)));
    if (existing) {
      if (body.message) existing.notes.push({ id: newId("note"), leadId: existing.id, body: String(body.message), createdAt: isoNow() });
      existing.status = "NEW";
      state.record("lead", { listingId: listing.id, deduplicated: true });
      return ok({ id: existing.id, deduplicated: true });
    }
    const lead = {
      id: newId("lead"), propertyId: listing.id, propertyTitle: listing.title, name: String(body.name).trim(), email: body.email, phone,
      message: body.message ?? null, status: "NEW", source: "ENQUIRY", phoneVerified, promotionToken: body.promotionToken ?? null,
      seekerKey: user?.key ?? null, createdAt: isoNow(), firstRespondedAt: null, followUpAt: null, notes: [],
    };
    state.leads.push(lead);
    const promoted = body.promotionToken ? attributeLead(state, body.promotionToken, listing.id) : false;
    state.record("lead", { listingId: listing.id, ref: listing.ref, signedIn: Boolean(user), phoneVerified, promoted, withToken: Boolean(body.promotionToken) });
    return json(201, { id: lead.id, status: lead.status, createdAt: lead.createdAt, ...(verificationToken ? { verificationToken } : {}) });
  }, { group: "leads" });

  // -- my enquiries (BE3-14) ---------------------------------------------------
  router.add("GET", "/api/v1/me/enquiries", (ctx) => {
    const { user, error } = requireUser(ctx);
    if (error) return error;
    const { state } = ctx;
    const mine = state.leads.filter((l) => l.seekerKey === user.key).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const rows = mine.map((lead) => {
      const listing = state.listingById(lead.propertyId);
      return {
        id: lead.id, type: lead.source === "CONTACT_REVEAL" ? "CONTACT_REVEAL" : "ENQUIRY", createdAt: lead.createdAt, message: lead.message,
        listing: listing ? {
          id: listing.id, ref: listing.ref, slug: listing.slug, title: listing.title, live: isLive(listing), city: cityBySlug(listing.citySlug).name,
          localityName: localityBySlug(listing.localitySlug)?.name ?? null, price: listing.price, coverImageUrl: listing.images[0]?.url ?? null,
        } : null,
        revealedPhone: lead.source === "CONTACT_REVEAL" ? lead.revealedPhone ?? null : null,
      };
    });
    // legacyWeb=on: the pre-round-2 web reads a page of {propertyId, propertyTitle}.
    if (state.scenarios.legacyWeb === "on") {
      const legacy = rows.map((row, i) => ({ ...row, propertyId: mine[i].propertyId, propertyTitle: mine[i].propertyTitle }));
      return ok(paginate(legacy, ctx.query), PRIVATE);
    }
    return ok(rows, PRIVATE);
  }, { group: "enquiries" });

  // -- seller CRM ---------------------------------------------------------------
  const sellerLeads = (ctx) => {
    const { user, error } = requireUser(ctx);
    if (error) return { error };
    if (!isSeller(user) && user.role !== "ADMIN") return { error: problem(403, "forbidden", "Sellers only") };
    const ids = new Set(ctx.state.listings.filter((l) => l.ownerKey === user.key).map((l) => l.id));
    return { user, ids, leads: ctx.state.leads.filter((l) => ids.has(l.propertyId)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) };
  };

  router.add("GET", "/api/v1/properties/:id/leads", (ctx) => {
    const r = sellerLeads(ctx);
    if (r.error) return r.error;
    const listing = ctx.state.listingByIdOrRef(ctx.params.id);
    if (!listing || !r.ids.has(listing.id)) return problem(404, "listing_not_found", "No such listing");
    return ok(paginate(r.leads.filter((l) => l.propertyId === listing.id).map(leadView), ctx.query), PRIVATE);
  }, { group: "crm" });

  router.add("GET", "/api/v1/leads/counts", (ctx) => {
    const r = sellerLeads(ctx);
    if (r.error) return r.error;
    const ids = (ctx.query.get("propertyIds") ?? "").split(",").filter(Boolean);
    if (ids.length > 50) return problem(400, "invalid_parameter", "At most 50 ids");
    const out = {};
    for (const id of ids) {
      if (!r.ids.has(id)) continue;
      const mine = r.leads.filter((l) => l.propertyId === id);
      out[id] = { total: mine.length, new: mine.filter((l) => l.status === "NEW").length };
    }
    return ok(out, PRIVATE);
  }, { group: "crm" });

  router.add("GET", "/api/v1/leads/stats", (ctx) => {
    const r = sellerLeads(ctx);
    if (r.error) return r.error;
    const responded = r.leads.filter((l) => l.firstRespondedAt).length;
    return ok({ windowDays: 30, total: r.leads.length, newCount: r.leads.filter((l) => l.status === "NEW").length, responded,
      responseRatePercent: r.leads.length ? Math.round((responded / r.leads.length) * 100) : 0, medianFirstResponseMinutes: responded ? 60 : null }, PRIVATE);
  }, { group: "crm" });

  router.add("GET", "/api/v1/leads/follow-ups", (ctx) => {
    const r = sellerLeads(ctx);
    if (r.error) return r.error;
    const due = ctx.query.get("due") === "true";
    return ok(paginate(r.leads.filter((l) => l.followUpAt && (!due || Date.parse(l.followUpAt) <= Date.now())).map(leadView), ctx.query), PRIVATE);
  }, { group: "crm" });

  router.add("GET", "/api/v1/leads/export.csv", (ctx) => {
    const r = sellerLeads(ctx);
    if (r.error) return r.error;
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = ["createdAt,listing,name,email,phone,status,source", ...r.leads.map((l) =>
      [l.createdAt, l.propertyTitle, l.name, l.email, l.phone, l.status, l.source].map(esc).join(","))];
    return raw(200, Buffer.from(`${lines.join("\n")}\n`), "text/csv; charset=utf-8", { ...PRIVATE, "Content-Disposition": 'attachment; filename="leads.csv"' });
  }, { group: "crm" });

  router.add("GET", "/api/v1/leads", (ctx) => {
    const r = sellerLeads(ctx);
    if (r.error) return r.error;
    return ok(paginate(r.leads.map(leadView), ctx.query), PRIVATE);
  }, { group: "crm" });

  const ownedLead = (ctx) => {
    const r = sellerLeads(ctx);
    if (r.error) return r;
    const lead = r.leads.find((l) => l.id === ctx.params.id);
    return lead ? { lead } : { error: problem(404, "lead_not_found", "No such lead") };
  };
  const respond = (lead) => { lead.firstRespondedAt = lead.firstRespondedAt ?? isoNow(); };

  router.add("PATCH", "/api/v1/leads/:id", (ctx) => {
    const { lead, error } = ownedLead(ctx);
    if (error) return error;
    if (!["NEW", "CONTACTED", "QUALIFIED", "CLOSED", "SPAM"].includes(ctx.body?.status)) return fieldErrors([{ field: "status", code: "invalid", message: "Unknown status" }]);
    lead.status = ctx.body.status;
    if (lead.status !== "NEW") respond(lead);
    return ok(leadView(lead), PRIVATE);
  }, { group: "crm" });

  router.add("GET", "/api/v1/leads/:id/notes", (ctx) => {
    const { lead, error } = ownedLead(ctx);
    return error ?? ok([...lead.notes].reverse(), PRIVATE);
  }, { group: "crm" });

  router.add("POST", "/api/v1/leads/:id/notes", (ctx) => {
    const { lead, error } = ownedLead(ctx);
    if (error) return error;
    const text = String(ctx.body?.body ?? "").trim();
    if (!text) return fieldErrors([{ field: "body", code: "required", message: "Write a note" }]);
    const note = { id: newId("note"), leadId: lead.id, body: text, createdAt: isoNow() };
    lead.notes.push(note);
    respond(lead);
    return json(201, note, PRIVATE);
  }, { group: "crm" });

  router.add("PUT", "/api/v1/leads/:id/follow-up", (ctx) => {
    const { lead, error } = ownedLead(ctx);
    if (error) return error;
    lead.followUpAt = ctx.body?.followUpAt ?? null;
    return ok(leadView(lead), PRIVATE);
  }, { group: "crm" });
}
