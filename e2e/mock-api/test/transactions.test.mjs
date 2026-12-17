// QA2-H: promotion counting (§3.11), contact reveal and enquiries (§3.5,
// §3.6), identity (§3.7), media (§3.13), billing (§3.14), moderation,
// saved searches (§3.15) and notifications (§3.16).
import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { createHmac } from "node:crypto";
import { checkoutSignature } from "../lib/util.mjs";
import { sleep, startTestMock } from "./helpers.mjs";

const mock = startTestMock();
beforeEach(() => mock.reset());

const PAGE_VIEW = "0b8f3c1e-5d2a-4f6b-9a7c-1e2d3c4b5a69";
async function servedTop() {
  await mock.scenario({ shuffle: "off" });
  return (await mock.api("/api/v1/search/promoted?surfaces=SEARCH_TOP&city=bengaluru&listingType=RENT")).json.top;
}

describe("promotion beacon and clicks (§3.11)", () => {
  it("counts an impression once per page view and slot, and records every event", async () => {
    const [item] = await servedTop();
    const send = (events, opts = {}) => mock.api("/api/v1/analytics/promotion-events", { method: "POST", body: { pageViewId: PAGE_VIEW, events }, ...opts });
    assert.equal((await send([{ type: "IMPRESSION", token: item.impressionToken }])).status, 202);
    assert.equal((await send([{ type: "IMPRESSION", token: item.impressionToken }])).status, 202);
    assert.equal((await send([{ type: "CLICK", token: item.impressionToken }], { headers: { "User-Agent": "Googlebot/2.1" } })).status, 202);
    const rows = await mock.recorded("promotion-event");
    assert.deepEqual(rows.map((r) => [r.type, r.counted, r.reason]), [["IMPRESSION", true, null], ["IMPRESSION", false, "duplicate"], ["CLICK", false, "bot"]]);
    assert.equal(rows[0].placementId, item.placementId);
    assert.equal(rows[0].surface, "SEARCH_TOP");
    const counts = (await mock.api("/__recorded?kind=counts")).json;
    assert.equal(counts.find((c) => c.placementId === item.placementId).impressions, 1);
  });

  it("does not count the seller's own views and refuses forged tokens or bad bodies", async () => {
    const [item] = await servedTop();
    const owner = (await mock.api("/__fixtures")).json.listings.find((l) => l.id === item.listing.id).ownerKey;
    await mock.api("/api/v1/analytics/promotion-events", { method: "POST", as: owner, body: { pageViewId: PAGE_VIEW, events: [{ type: "IMPRESSION", token: item.impressionToken }] } });
    assert.equal((await mock.recorded("promotion-event"))[0].reason, "self_view");
    const forged = `${item.impressionToken.slice(0, -4)}AAAA`;
    assert.equal((await mock.api("/api/v1/analytics/promotion-events", { method: "POST", body: { pageViewId: PAGE_VIEW, events: [{ type: "IMPRESSION", token: forged }] } })).json.code, "invalid_token");
    assert.equal((await mock.api("/api/v1/analytics/promotion-events", { method: "POST", body: { pageViewId: "nope", events: [] } })).status, 400);
    const expired = (await mock.api("/__tokens?purpose=promo&listing=b1r2k0a1&surface=SEARCH_TOP&expired=1")).json.token;
    assert.equal((await mock.api("/api/v1/analytics/promotion-events", { method: "POST", body: { pageViewId: PAGE_VIEW, events: [{ type: "IMPRESSION", token: expired }] } })).status, 400);
  });

  it("the /r/ click intake answers LIVE or GONE, deduplicates within ten minutes and records the edge key state", async () => {
    const [item] = await servedTop();
    const edge = { "X-Nivas-Edge-Key": "test-edge" };
    assert.equal((await mock.api("/api/v1/analytics/promotion-clicks", { method: "POST", body: { token: item.impressionToken } })).status, 401);
    await mock.api("/__recorded", { method: "DELETE" });
    const click = (token, extra = {}) => mock.api("/api/v1/analytics/promotion-clicks", { method: "POST", headers: edge, body: { token, userAgent: "Mozilla/5.0", method: "GET", ...extra } });
    const live = (await click(item.impressionToken)).json;
    assert.deepEqual(live, { state: "LIVE", ref: item.listing.ref, slug: item.listing.slug, citySlug: "bengaluru" });
    await click(item.impressionToken);
    await click(item.impressionToken, { method: "HEAD" });
    assert.deepEqual((await mock.recorded("promotion-click")).map((r) => r.reason), [null, "duplicate", "head"]);
    await mock.api(`/__listings/${item.listing.ref}`, { method: "PATCH", body: { status: "RENTED" } });
    assert.deepEqual((await mock.api("/api/v1/analytics/promotion-clicks", { method: "POST", headers: edge, body: { token: (await mock.api(`/__tokens?purpose=promo&listing=${item.listing.ref}&surface=SEARCH_TOP`)).json.token } })).json,
      { state: "GONE", citySlug: "bengaluru" });
    assert.equal((await click("v1.bad.token")).status, 400);
  });

  it("an enquiry carrying a promotion token is attributed to the placement only after a click on it", async () => {
    const [item] = await servedTop();
    const enquire = (phone) => mock.api(`/api/v1/properties/${item.listing.id}/leads`, { method: "POST",
      body: { name: "Test Seeker", email: `test${phone.slice(-1)}@example.com`, phone, message: "Is it available?", promotionToken: item.impressionToken } });
    const leads = async () => (await mock.api("/__recorded?kind=counts")).json.find((c) => c.placementId === item.placementId)?.leads ?? 0;
    // DEC-44 c / DEC-59: credited to a click of that token in the 24 h before the lead, not to the token's age.
    assert.equal((await enquire("9876500001")).status, 201);
    assert.equal((await mock.recorded("lead")).at(-1).promoted, false);
    assert.equal(await leads(), 0);
    await mock.api("/api/v1/analytics/promotion-events", { method: "POST", body: { pageViewId: PAGE_VIEW, events: [{ type: "CLICK", token: item.impressionToken }] } });
    assert.equal((await enquire("9876500002")).status, 201);
    assert.equal((await mock.recorded("lead")).at(-1).promoted, true);
    assert.equal(await leads(), 1);
  });

  it("WEB tokens last 24 hours, INAPP and EMAIL tokens 30 days (DEC-59)", async () => {
    const lifetime = (token) => {
      const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
      return (claims.exp - claims.iat) / 3600;
    };
    const [item] = await servedTop();
    assert.equal(lifetime(item.impressionToken), 24);
    for (const channel of ["INAPP", "EMAIL"]) {
      const { token } = (await mock.api(`/__tokens?purpose=promo&channel=${channel}&surface=SEARCH_TOP`)).json;
      assert.equal(lifetime(token), 30 * 24, channel);
    }
  });
});

describe("contact reveal and enquiries (§3.5, §3.6)", () => {
  const reveal = (ref, as, body) => mock.api(`/api/v1/properties/${ref}/contact-reveal`, { method: "POST", as, body });

  it("follows the reveal matrix", async () => {
    assert.equal((await reveal("b1r2k0a1")).status, 401);
    assert.equal((await reveal("b1r2k0a1", "seeker-unverified")).json.code, "phone_verification_required");
    assert.equal((await reveal("b1r2k0a6", "seeker")).json.code, "seller_enquiries_only");
    assert.equal((await reveal("b1r2k0a1", "owner")).json.code, "own_listing");
    assert.equal((await reveal("g0ne0001", "seeker")).status, 404);
    const ok = await reveal("b1r2k0a1", "seeker");
    assert.equal(ok.status, 200);
    assert.equal(ok.json.phone, "+919800000201");
    assert.equal(ok.json.displayPhone, "+91 98000 00201");
    assert.equal(ok.headers.get("cache-control"), "private, no-store");
    const mine = (await mock.api("/api/v1/me/enquiries", { as: "seeker" })).json;
    assert.ok(Array.isArray(mine));
    assert.equal(mine[0].type, "CONTACT_REVEAL");
    assert.equal(mine[0].revealedPhone, "+919800000201");
    await mock.scenario({ legacyWeb: "on" });
    const legacy = (await mock.api("/api/v1/me/enquiries?page=0&size=10", { as: "seeker" })).json;
    assert.equal(legacy.content[0].propertyTitle, mine[0].listing.title);
  });

  it("DEC-64: an unverified seller's number is never revealed until they verify; enquiries still work", async () => {
    const detail = (await mock.api("/api/v1/properties/h2kdp001")).json;
    assert.equal(detail.seller.phoneVerified, false);
    const leadsBefore = (await mock.recorded("reveal")).length;
    const refused = await reveal("h2kdp001", "seeker");
    assert.equal(refused.status, 403);
    assert.equal(refused.json.code, "seller_enquiries_only");
    assert.equal(refused.json.phone, undefined);
    assert.equal((await mock.recorded("reveal")).length, leadsBefore, "no reveal record, no lead");
    assert.ok(!(await mock.api("/api/v1/me/enquiries", { as: "seeker" })).json.some((e) => e.listing?.ref === "h2kdp001"));
    const enquiry = await mock.api("/api/v1/properties/h2kdp001/leads", { method: "POST", as: "seeker",
      body: { name: "Sana Seeker", email: "seeker@nivas.demo", phone: "9800000101", message: "Is it available?" } });
    assert.equal(enquiry.status, 201);
    // The seller verifies their number; reveal works at once.
    await mock.api("/api/v1/auth/me/phone/request", { method: "POST", as: "owner-unverified", body: { phone: "9800000204" } });
    assert.equal((await mock.api("/api/v1/auth/me/phone/verify", { method: "POST", as: "owner-unverified", body: { phone: "9800000204", code: "123456" } })).status, 200);
    const shown = await reveal("h2kdp001", "seeker");
    assert.equal(shown.status, 200);
    assert.equal(shown.json.phone, "+919800000204");
  });

  it("B3-W1-3: asking for a code for a taken number is 202 with no code; verifying it is 409 phone_in_use", async () => {
    const otpsBefore = (await mock.recorded("otp")).length;
    const asked = await mock.api("/api/v1/auth/me/phone/request", { method: "POST", as: "seeker-unverified", body: { phone: "9800000201" } });
    assert.equal(asked.status, 202);
    assert.equal((await mock.recorded("otp")).length, otpsBefore, "no code is sent for a taken number");
    const verify = await mock.api("/api/v1/auth/me/phone/verify", { method: "POST", as: "seeker-unverified", body: { phone: "9800000201", code: "123456" } });
    assert.equal(verify.status, 409);
    assert.equal(verify.json.code, "phone_in_use");
  });

  it("reveal scenarios: unavailable and rate-limited", async () => {
    await mock.scenario({ reveal: "unavailable" });
    assert.equal((await reveal("b1r2k0a1", "seeker")).status, 503);
    await mock.scenario({ reveal: "rate-limited" });
    const r = await reveal("b1r2k0a1", "seeker");
    assert.equal(r.status, 429);
    assert.equal(r.headers.get("retry-after"), "1800");
  });

  it("an enquiry is validated, deduplicated for a day, and visible in the seller's CRM", async () => {
    const body = { name: "Test Seeker", email: "test@example.com", phone: "98765 00002", message: "Hello" };
    assert.deepEqual((await mock.api("/api/v1/properties/b1r2k0a1/leads", { method: "POST", body: { ...body, email: "x" } })).json.errors.map((e) => e.field), ["email"]);
    const first = await mock.api("/api/v1/properties/b1r2k0a1/leads", { method: "POST", body });
    assert.equal(first.status, 201);
    const again = await mock.api("/api/v1/properties/b1r2k0a1/leads", { method: "POST", body: { ...body, message: "Again" } });
    assert.deepEqual(again.json, { id: first.json.id, deduplicated: true });
    const crm = (await mock.api("/api/v1/properties/b1r2k0a1/leads", { as: "owner" })).json;
    assert.ok(crm.content.some((l) => l.id === first.json.id));
    assert.equal((await mock.api("/api/v1/properties/b1r2k0a1/leads", { as: "owner2" })).status, 404);
    assert.equal((await mock.api(`/api/v1/leads/${first.json.id}`, { method: "PATCH", as: "owner", body: { status: "CONTACTED" } })).json.status, "CONTACTED");
    const csv = await mock.api("/api/v1/leads/export.csv", { as: "owner" });
    assert.match(csv.headers.get("content-type"), /text\/csv/);
    assert.doesNotMatch(JSON.stringify(await mock.recorded()), /98765/);
  });

  it("leadOtp=required asks anonymous seekers for a code and returns a reusable verification token", async () => {
    await mock.scenario({ leadOtp: "required" });
    const body = { name: "Test Seeker", email: "otp@example.com", phone: "9876500003" };
    assert.equal((await mock.api("/api/v1/properties/b1r2k0a1/leads", { method: "POST", body })).json.code, "otp_required");
    assert.equal((await mock.api("/api/v1/properties/b1r2k0a1/leads/otp", { method: "POST", body: { phone: body.phone } })).status, 202);
    assert.equal((await mock.api("/api/v1/properties/b1r2k0a1/leads", { method: "POST", body: { ...body, otpCode: "000000" } })).json.code, "invalid_code");
    const ok = await mock.api("/api/v1/properties/b1r2k0a1/leads", { method: "POST", body: { ...body, otpCode: "123456" } });
    assert.equal(ok.status, 201);
    assert.match(ok.json.verificationToken, /^v1\./);
    const reuse = await mock.api("/api/v1/properties/b1r2k0a2/leads", { method: "POST", body: { ...body, verificationToken: ok.json.verificationToken } });
    assert.equal(reuse.status, 201);
    assert.equal((await mock.api("/api/v1/properties/b1r2k0a3/leads", { method: "POST", body: { ...body, phone: "9876500004", verificationToken: ok.json.verificationToken } })).status, 400);
  });

  it("sms=unavailable fails every SMS OTP send with sms_unavailable", async () => {
    await mock.scenario({ sms: "unavailable" });
    assert.equal((await mock.api("/api/v1/properties/b1r2k0a1/leads/otp", { method: "POST", body: { phone: "9876500005" } })).json.code, "sms_unavailable");
    assert.equal((await mock.api("/api/v1/auth/otp/request", { method: "POST", body: { phone: "9876500005" } })).json.code, "sms_unavailable");
    assert.equal((await mock.api("/api/v1/auth/me/phone/request", { method: "POST", as: "seeker-unverified", body: { phone: "9876500005" } })).status, 503);
  });
});

describe("identity (§3.7)", () => {
  it("password login, refresh and me", async () => {
    const r = await mock.api("/api/v1/auth/login", { method: "POST", body: { email: "owner@nivas.demo", password: "demo-password-1234" } });
    assert.equal(r.status, 200);
    assert.equal(r.json.accessToken, "mock-access.owner");
    assert.equal((await mock.api("/api/v1/auth/login", { method: "POST", body: { email: "owner@nivas.demo", password: "wrong" } })).json.code, "invalid_credentials");
    assert.equal((await mock.api("/api/v1/auth/refresh", { method: "POST", body: { refreshToken: r.json.refreshToken } })).status, 200);
    const me = await mock.api("/api/v1/auth/me", { headers: { Authorization: `Bearer ${r.json.accessToken}` } });
    assert.equal(me.json.email, "owner@nivas.demo");
    assert.equal((await mock.api("/api/v1/auth/me")).json.code, "unauthenticated");
  });

  it("sign out of all devices revokes every refresh token, the caller's included; access tokens run to expiry (UAT-225)", async () => {
    const reg = await mock.api("/api/v1/auth/register", { method: "POST", body: { email: "everywhere@example.com", password: "long-enough-1", fullName: "Two Devices" } });
    const other = await mock.api("/api/v1/auth/login", { method: "POST", body: { email: "everywhere@example.com", password: "long-enough-1" } });
    const bearer = (t) => ({ headers: { Authorization: `Bearer ${t}` } });
    assert.equal((await mock.api("/api/v1/auth/logout-all", { method: "POST", ...bearer(reg.json.accessToken) })).status, 204);
    // Stateless 15-minute JWTs in the real API (RefreshTokenStore.revokeAll touches refresh tokens only).
    assert.equal((await mock.api("/api/v1/auth/me", bearer(other.json.accessToken))).status, 200);
    assert.equal((await mock.api("/api/v1/auth/me", bearer(reg.json.accessToken))).status, 200);
    assert.equal((await mock.api("/api/v1/auth/me", bearer(`${other.json.accessToken}~expired`))).status, 401, "an expired access token is 401");
    assert.equal((await mock.api("/api/v1/auth/refresh", { method: "POST", body: { refreshToken: other.json.refreshToken } })).status, 401);
    assert.equal((await mock.api("/api/v1/auth/refresh", { method: "POST", body: { refreshToken: reg.json.refreshToken } })).status, 401);
    const again = await mock.api("/api/v1/auth/login", { method: "POST", body: { email: "everywhere@example.com", password: "long-enough-1" } });
    assert.match(again.json.accessToken, /~g1$/);
    assert.equal((await mock.api("/api/v1/auth/me", bearer(again.json.accessToken))).json.email, "everywhere@example.com");
    assert.equal((await mock.api("/api/v1/auth/refresh", { method: "POST", body: { refreshToken: again.json.refreshToken } })).status, 200);
    assert.equal((await mock.api("/api/v1/auth/logout-all", { method: "POST" })).status, 401);
  });

  it("phone OTP sign-in creates an account on first use", async () => {
    assert.equal((await mock.api("/api/v1/auth/otp/request", { method: "POST", body: { phone: "9876500010" } })).json.phone, "+91******0010");
    assert.equal((await mock.api("/api/v1/auth/otp/verify", { method: "POST", body: { phone: "9876500010", code: "111111" } })).status, 400);
    const r = await mock.api("/api/v1/auth/otp/verify", { method: "POST", body: { phone: "9876500010", code: "123456" } });
    assert.equal(r.status, 200);
    assert.equal((await mock.api("/api/v1/auth/me", { headers: { Authorization: `Bearer ${r.json.accessToken}` } })).json.phone, "+919876500010");
    assert.equal((await mock.api("/api/v1/auth/otp/request", { method: "POST", body: { phone: "9876500010", channel: "WHATSAPP" } })).json.code, "channel_unavailable");
  });

  it("registers, resets a password via the recorded token, and deletes an account", async () => {
    const reg = await mock.api("/api/v1/auth/register", { method: "POST", body: { email: "new@example.com", password: "long-enough-1", fullName: "New Person" } });
    assert.equal(reg.status, 201);
    assert.equal((await mock.api("/api/v1/auth/register", { method: "POST", body: { email: "new@example.com", password: "long-enough-1", fullName: "Again" } })).json.code, "email_in_use");
    await mock.api("/api/v1/auth/password/forgot", { method: "POST", body: { email: "seeker@nivas.demo" } });
    const [{ token }] = await mock.recorded("password-reset");
    assert.equal((await mock.api("/api/v1/auth/password/reset", { method: "POST", body: { token, newPassword: "another-password-9" } })).status, 204);
    assert.equal((await mock.api("/api/v1/auth/login", { method: "POST", body: { email: "seeker@nivas.demo", password: "another-password-9" } })).status, 200);
    assert.equal((await mock.api("/api/v1/auth/me", { method: "DELETE", as: "owner2", body: { confirm: "DELETE", currentPassword: "demo-password-1234" } })).status, 204);
    assert.equal((await mock.api("/api/v1/seo/listings/b1r2k0a6")).status, 410, "deleted accounts' listings are closed");
  });
});

describe("media uploads (§3.13)", () => {
  it("config, presign, PUT, complete and READY after processing", async () => {
    assert.equal((await mock.api("/api/v1/media/config")).json.enabled, true);
    const presign = await mock.api("/api/v1/media/uploads", { method: "POST", as: "owner", body: { contentType: "image/jpeg", sizeBytes: 4 } });
    assert.equal(presign.status, 201);
    const { uploadId, upload } = presign.json;
    assert.equal(upload.url, `${mock.url}/__upload/${uploadId}`);
    assert.equal((await mock.api(`/api/v1/media/uploads/${uploadId}/complete`, { method: "POST", as: "owner" })).json.code, "upload_missing");
    const bad = await fetch(upload.url, { method: "PUT", headers: { "Content-Type": "image/png" }, body: "abcd" });
    assert.equal(bad.status, 403);
    assert.equal((await fetch(upload.url, { method: "PUT", headers: upload.headers, body: "abcd" })).status, 200);
    assert.equal((await mock.api(`/api/v1/media/uploads/${uploadId}/complete`, { method: "POST", as: "owner" })).status, 202);
    assert.equal((await mock.api(`/api/v1/media/uploads/${uploadId}`, { as: "owner" })).json.status, "QUEUED");
    await sleep(1100);
    const ready = (await mock.api(`/api/v1/media/uploads/${uploadId}`, { as: "owner" })).json;
    assert.equal(ready.status, "READY");
    assert.match(ready.image.url, /\/__img\/m\//);
    assert.equal((await mock.api(`/api/v1/media/uploads/${uploadId}`, { as: "owner2" })).status, 404);
    const listing = await mock.api("/api/v1/properties", { method: "POST", as: "owner", body: {
      title: "Bright 1 BHK near the park", description: "One bedroom, one bathroom, close to the main road and shops.", listingType: "RENT",
      propertyType: "APARTMENT", price: 30000, bedrooms: 1, city: "Bengaluru", state: "Karnataka", localitySlug: "bengaluru-hsr-layout", pincode: "560102",
      images: [{ mediaId: uploadId }] } });
    assert.equal(listing.status, 201);
  });

  it("media scenarios: disabled, quota, reject", async () => {
    await mock.scenario({ media: "disabled" });
    assert.equal((await mock.api("/api/v1/media/config")).json.enabled, false);
    assert.equal((await mock.api("/api/v1/media/uploads", { method: "POST", as: "owner", body: { contentType: "image/jpeg", sizeBytes: 4 } })).json.code, "uploads_disabled");
    await mock.scenario({ media: "quota" });
    assert.equal((await mock.api("/api/v1/media/uploads", { method: "POST", as: "owner", body: { contentType: "image/jpeg", sizeBytes: 4 } })).status, 429);
    assert.equal((await mock.api("/api/v1/media/uploads", { method: "POST", as: "seeker", body: { contentType: "image/jpeg", sizeBytes: 4 } })).status, 403);
  });
});

describe("billing (§3.14)", () => {
  it("lists packages gated by the live surfaces, with preview and eligibility for a listing", async () => {
    const all = (await mock.api("/api/v1/packages")).json.map((p) => p.code);
    assert.ok(all.includes("BOOST_SEARCH") && all.includes("ALERT_SPONSOR"));
    await mock.scenario({ surfacesLive: "default" });
    const gated = (await mock.api("/api/v1/packages")).json.map((p) => p.code);
    assert.deepEqual(gated, ["FREE_LISTING", "LISTING_5", "LISTING_25", "BOOST_CITY_HOME", "AUDIENCE_MAXIMIZER"]);
    await mock.scenario({ surfacesLive: "all" });
    const forListing = (await mock.api("/api/v1/packages?listingId=b1r3h5r3", { as: "owner" })).json;
    const locality = forListing.find((p) => p.code === "BOOST_LOCALITY");
    assert.equal(locality.eligible, true);
    assert.equal(locality.preview[0].scopeName, "HSR Layout");
    assert.equal(forListing.find((p) => p.code === "BOOST_SEARCH").ineligibleReason, "sold_out");
    assert.equal((await mock.api("/api/v1/packages?listingId=b1r3h5r3", { as: "owner2" })).json.find((p) => p.code === "BOOST_LOCALITY").ineligibleReason, "not_your_listing");
  });

  it("checkout -> gateway signature -> confirm makes the order PAID and the placement serve", async () => {
    const body = { packageCode: "BOOST_LOCALITY", listingId: "b1r3h5r3", couponCode: "welcome10" };
    const headers = { "Idempotency-Key": "test-key-1" };
    const r = await mock.api("/api/v1/checkout", { method: "POST", as: "owner", body, headers });
    assert.equal(r.status, 201);
    assert.equal(r.json.gateway.name, "razorpay");
    assert.equal(r.json.gateway.keyId, "rzp_test_localonly");
    assert.equal(r.json.gateway.amountPaise, 26910);
    assert.equal((await mock.api("/api/v1/checkout", { method: "POST", as: "owner", body, headers })).json.orderId, r.json.orderId, "idempotent");
    const signed = (await mock.api("/__checkout/sign", { method: "POST", body: { gatewayOrderId: r.json.gateway.gatewayOrderId } })).json;
    const confirm = (sig) => mock.api(`/api/v1/orders/${r.json.orderId}/confirm`, { method: "POST", as: "owner",
      body: { gatewayOrderId: signed.razorpay_order_id, gatewayPaymentId: signed.razorpay_payment_id, signature: sig } });
    assert.equal((await confirm("0".repeat(64))).json.code, "invalid_signature");
    assert.deepEqual((await confirm(signed.razorpay_signature)).json, { status: "PAID" });
    assert.equal(signed.razorpay_signature, checkoutSignature(signed.razorpay_order_id, signed.razorpay_payment_id));
    const order = (await mock.api(`/api/v1/orders/${r.json.orderId}`, { as: "owner" })).json;
    assert.equal(order.placements[0].surface, "LOCALITY_TOP");
    assert.equal(order.couponCode, "WELCOME10");
    assert.deepEqual(order.invoice.taxLines.map((t) => [t.label, t.ratePercent]), [["CGST", 9], ["SGST", 9]]);
    assert.equal(order.invoice.taxLines[0].amount, order.invoice.taxLines[0].amountPaise / 100);
    const invoice = (await mock.api(`/api/v1/orders/${r.json.orderId}/invoice`, { as: "owner" })).json;
    assert.equal(invoice.taxablePaise + invoice.cgstPaise + invoice.sgstPaise, invoice.totalPaise);
    const top = (await mock.api("/api/v1/search/promoted?surfaces=LOCALITY_TOP&city=bengaluru&listingType=RENT&localitySlugs=bengaluru-hsr-layout")).json.top;
    assert.equal(top[0].listing.ref, "b1r3h5r3");
    const delivery = (await mock.api(`/api/v1/orders/${r.json.orderId}/delivery`, { as: "owner" })).json;
    assert.equal(delivery.placements.length, 1);
    const pdf = await fetch(`${mock.url}/api/v1/orders/${r.json.orderId}/invoice.pdf`, { headers: { Authorization: "Bearer mock-access.owner" } });
    assert.equal(pdf.headers.get("content-type"), "application/pdf");
    assert.match(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), /%PDF-/);
    assert.equal((await mock.api(`/api/v1/orders/${r.json.orderId}`, { as: "owner2" })).status, 404);
  });

  it("has orders in every state, and failure, cancel and retry behave", async () => {
    const orders = (await mock.api("/api/v1/orders?size=100", { as: "owner" })).json.content;
    for (const s of ["PAID", "PENDING", "FAILED", "EXPIRED", "CANCELLED", "REFUNDED"]) assert.ok(orders.some((o) => o.status === s), s);
    const failed = orders.find((o) => o.status === "FAILED");
    assert.equal(failed.failureReason, "payment_declined");
    assert.equal((await mock.api(`/api/v1/orders/${failed.id}/invoice`, { as: "owner" })).status, 404);
    const pending = orders.find((o) => o.status === "PENDING");
    assert.equal((await mock.api(`/api/v1/orders/${pending.id}/cancel`, { method: "POST", as: "owner" })).json.status, "CANCELLED");
    const refunded = orders.find((o) => o.status === "REFUNDED");
    assert.equal(refunded.creditNotes.length, 1);
    const paid = orders.find((o) => o.status === "PAID" && o.placements.length);
    const delivery = (await mock.api(`/api/v1/orders/${paid.id}/delivery`, { as: "owner" })).json;
    assert.ok(delivery.placements[0].days.length >= 1);
    const csv = await mock.api(`/api/v1/orders/${paid.id}/delivery.csv`, { as: "owner" });
    assert.match(csv.text, /^date,surface,scope,impressions,clicks,leads\n/);
  });

  it("checkout takes listingId (propertyId as an alias), ignores a client city and shows the booked scope (DEC-61, DEC-62)", async () => {
    const fixture = (await mock.api("/__fixtures")).json.listings.find((l) => l.ref === "b1r3h5r3");
    const viaAlias = await mock.api("/api/v1/checkout", { method: "POST", as: "owner", body: { packageCode: "BOOST_LOCALITY", propertyId: fixture.id, city: "mumbai" } });
    assert.equal(viaAlias.status, 201);
    assert.equal(viaAlias.json.scopeKey, fixture.localitySlug, "the scope is the listing's locality, not the client's city");
    assert.ok(viaAlias.json.scopeName);
    assert.ok(viaAlias.json.scopes.every((s) => s.scopeKey !== "mumbai"));
    const order = (await mock.api(`/api/v1/orders/${viaAlias.json.orderId}`, { as: "owner" })).json;
    assert.equal(order.listingId, fixture.id);
    assert.equal(order.scopeKey, fixture.localitySlug);
    const both = await mock.api("/api/v1/checkout", { method: "POST", as: "owner", body: { packageCode: "BOOST_LOCALITY", listingId: fixture.id, propertyId: "b1r2k0a2" } });
    assert.equal(both.status, 400);
    assert.equal(both.json.code, "invalid_parameter");
  });

  it("a declined payment fails the order; paidPlans=off and sold-out are refused", async () => {
    const r = await mock.api("/api/v1/checkout", { method: "POST", as: "owner", body: { packageCode: "BOOST_LOCALITY", listingId: "b1r3h5r3" } });
    await mock.api("/__checkout/fail", { method: "POST", body: { gatewayOrderId: r.json.gatewayOrderId } });
    assert.equal((await mock.api(`/api/v1/orders/${r.json.orderId}`, { as: "owner" })).json.status, "FAILED");
    assert.equal((await mock.api("/api/v1/checkout", { method: "POST", as: "owner", body: { packageCode: "BOOST_SEARCH", listingId: "b1r2k0a2" } })).json.code, "sold_out");
    assert.equal((await mock.api("/api/v1/checkout", { method: "POST", as: "seeker", body: { packageCode: "LISTING_5" } })).status, 403);
    await mock.scenario({ paidPlans: "off" });
    assert.equal((await mock.api("/api/v1/checkout", { method: "POST", as: "owner", body: { packageCode: "LISTING_5" } })).json.code, "paid_plans_disabled");
  });

  it("validates GSTINs (T-26) and stores billing details", async () => {
    const base = { legalName: "Priya Sharma", addressLine1: "1 MG Road", city: "Bengaluru", pincode: "560001" };
    const put = (gstin) => mock.api("/api/v1/me/billing-details", { method: "PUT", as: "owner", body: { ...base, gstin } });
    assert.equal((await put("29ABCDE1234F1ZW")).status, 200);
    assert.equal((await put("27ABCDE1234F1Z0")).json.stateCode, "27");
    assert.equal((await put("29ABCDE1234F1Z5")).json.code, "invalid_gstin");
    assert.equal((await mock.api("/api/v1/me/billing-details", { as: "owner2" })).status, 204);
  });
});

describe("moderation and admin (§3.13)", () => {
  it("admin routes are 401 anonymous, 403 for non-admins", async () => {
    assert.equal((await mock.api("/api/v1/admin/moderation/queue")).status, 401);
    assert.equal((await mock.api("/api/v1/admin/moderation/queue", { as: "owner" })).status, 403);
    assert.equal((await mock.api("/api/v1/admin/moderation/queue", { as: "admin" })).status, 200);
  });

  it("a report shows in the queue; takedown makes the listing 410 and writes the audit", async () => {
    await mock.api("/api/v1/properties/b1r2k0a1/reports", { method: "POST", body: { reason: "WRONG_PRICE" } });
    const queue = (await mock.api("/api/v1/admin/moderation/queue?type=REPORTS", { as: "admin" })).json;
    assert.equal(queue.content[0].listing.ref, "b1r2k0a1");
    assert.equal(queue.content[0].openReports, 1);
    const seller = queue.content[0].seller;
    assert.deepEqual(Object.keys(seller).sort(), ["displayName", "firstListedAt", "joinedAt", "sellerType", "userId"]);
    assert.equal(seller.sellerType, "OWNER");
    assert.match(seller.displayName, /^\S+ [A-Z]\.$/, "short public form, never the full name");
    assert.equal((await mock.api("/api/v1/admin/listings/b1r2k0a1/takedown", { method: "POST", as: "admin", body: { reasonCode: "NOPE" } })).status, 400);
    assert.equal((await mock.api("/api/v1/admin/listings/b1r2k0a1/takedown", { method: "POST", as: "admin", body: { reasonCode: "FRAUD" } })).json.status, "ARCHIVED");
    assert.equal((await mock.api("/api/v1/seo/listings/b1r2k0a1")).status, 410);
    assert.deepEqual((await mock.api("/api/v1/admin/moderation/audit?listingId=b1r2k0a1", { as: "admin" })).json.map((a) => a.action), ["TAKEDOWN"]);
    await mock.api("/api/v1/admin/listings/b1r2k0a1/restore", { method: "POST", as: "admin" });
    assert.equal((await mock.api("/api/v1/seo/listings/b1r2k0a1")).status, 200);
  });
});

describe("saved searches, shortlist, compare (§3.15)", () => {
  it("creates with a frequency, lists, and rejects criteria without a place", async () => {
    const r = await mock.api("/api/v1/saved-searches", { method: "POST", as: "seeker", body: { name: "Pune flats", criteria: { city: "pune", listingType: "SALE" }, alertFrequency: "DAILY" } });
    assert.equal(r.status, 201);
    assert.equal(r.json.alertFrequency, "DAILY");
    assert.equal((await mock.api("/api/v1/saved-searches", { method: "POST", as: "seeker", body: { name: "x", criteria: {} } })).status, 400);
    assert.equal((await mock.api("/api/v1/saved-searches", { as: "seeker" })).json.length, 3);
    assert.ok((await mock.api(`/api/v1/saved-searches/${r.json.id}/results`, { as: "seeker" })).json.results.totalElements > 0);
    assert.equal((await mock.api(`/api/v1/saved-searches/${r.json.id}`, { method: "PUT", as: "seeker", body: { name: "Pune", criteria: { city: "pune" }, alertFrequency: "NONE" } })).json.alertFrequency, "OFF");
  });

  it("unsubscribe: preview, POST, and RFC 8058 one-click", async () => {
    const { token, savedSearchId } = (await mock.api("/__tokens?purpose=unsub")).json;
    assert.deepEqual((await mock.api(`/api/v1/saved-searches/unsubscribe/preview?t=${token}`)).json, { searchName: "2 BHK rent Bengaluru", scopes: ["SEARCH", "ALL"] });
    assert.equal((await mock.api("/api/v1/saved-searches/unsubscribe/preview?t=v1.x.y")).json.code, "invalid_token");
    assert.equal((await mock.api(`/api/v1/saved-searches/unsubscribe/one-click?t=${token}`, { method: "POST", form: { "List-Unsubscribe": "One-Click" } })).status, 204);
    assert.equal((await mock.api("/api/v1/saved-searches", { as: "seeker" })).json.find((s) => s.id === savedSearchId).alertFrequency, "OFF");
    assert.equal((await mock.api("/api/v1/saved-searches/unsubscribe", { method: "POST", body: { token, scope: "ALL" } })).status, 204);
    assert.ok((await mock.api("/api/v1/saved-searches", { as: "seeker" })).json.every((s) => s.alertFrequency === "OFF"));
    const expired = (await mock.api("/__tokens?purpose=unsub&expired=1")).json.token;
    assert.equal((await mock.api(`/api/v1/saved-searches/unsubscribe/preview?t=${expired}`)).status, 400);
  });

  it("shortlist, recently viewed and compare", async () => {
    assert.equal((await mock.api("/api/v1/shortlist/b1r2k0a1", { method: "PUT", as: "seeker", body: { note: "Near office" } })).status, 204);
    assert.equal((await mock.api("/api/v1/shortlist", { as: "seeker" })).json.find((s) => s.listing.ref === "b1r2k0a1").note, "Near office");
    await mock.api("/api/v1/properties/b1r2k0a2/views", { method: "POST", as: "seeker" });
    assert.equal((await mock.api("/api/v1/me/recently-viewed", { as: "seeker" })).json[0].ref ?? null, "b1r2k0a2");
    const cmp = (await mock.api("/api/v1/compare?ids=b1r2k0a1,b1r2k0a2")).json;
    assert.equal(cmp.listings.length, 2);
    assert.ok(cmp.rows.find((r) => r.label === "Price").differs);
    assert.equal((await mock.api("/api/v1/compare?ids=b1r2k0a1")).status, 400);
  });
});

describe("notifications (§3.16)", () => {
  it("the inbox carries the sponsored block with an INAPP token", async () => {
    const list = (await mock.api("/api/v1/notifications", { as: "seeker" })).json.content;
    const alert = list.find((n) => n.promotion);
    assert.equal(alert.promotion.creativeSlot, "alert_inapp_1");
    assert.match(alert.promotion.impressionToken, /^v1\./);
    assert.equal((await mock.api("/api/v1/notifications/unread-count", { as: "seeker" })).json.count, 1);
    assert.deepEqual((await mock.api("/api/v1/notifications/read-all", { method: "POST", as: "seeker" })).json, { updated: 1 });
  });

  it("preferences keep locked categories, and the category unsubscribe link works", async () => {
    const prefs = await mock.api("/api/v1/notifications/preferences", { method: "PUT", as: "seeker",
      body: { categories: [{ key: "TIPS_AND_OFFERS", email: true }, { key: "SECURITY", email: false }] } });
    assert.equal(prefs.json.categories.find((c) => c.key === "TIPS_AND_OFFERS").email, true);
    assert.equal(prefs.json.categories.find((c) => c.key === "SECURITY").email, true);
    const { token } = (await mock.api("/__tokens?purpose=unsub&category=ALERTS")).json;
    assert.equal((await mock.api("/api/v1/notifications/preferences/unsubscribe", { method: "POST", body: { token } })).status, 204);
    assert.equal((await mock.api("/api/v1/notifications/preferences", { as: "seeker" })).json.categories.find((c) => c.key === "ALERTS").email, false);
    // A category token for an account named by id (run accounts have no key).
    const owner = (await mock.api("/api/v1/auth/me", { as: "owner" })).json;
    const byId = (await mock.api(`/__tokens?purpose=unsub&category=ALERTS&user=${owner.id}`)).json.token;
    assert.equal((await mock.api("/api/v1/notifications/preferences/unsubscribe", { method: "POST", body: { token: byId } })).status, 204);
    assert.equal((await mock.api("/api/v1/notifications/preferences", { as: "owner" })).json.categories.find((c) => c.key === "ALERTS").email, false);
    assert.equal((await mock.api("/__tokens?purpose=unsub&category=ALERTS&user=nobody")).status, 404);
  });
});

describe("billing: webhook, idempotency conflicts and the order-expiry job (qa1 eca4c08 fixtures)", () => {
  const sign = (raw, secret = "dev-only-razorpay-webhook-secret-change-me") => createHmac("sha256", secret).update(raw).digest("hex");
  const post = (raw, headers = {}) => fetch(`${mock.url}/api/v1/payments/webhook`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: raw });

  it("a signed payment.captured webhook pays the order; a bad signature is 401 and kept only as hashes", async () => {
    const order = (await mock.api("/api/v1/checkout", { method: "POST", as: "owner", body: { packageCode: "BOOST_LOCALITY", listingId: "b1r3h5r3" } })).json;
    const raw = JSON.stringify({ entity: "event", event: "payment.captured", payload: { payment: { entity: {
      id: "pay_test1", entity: "payment", amount: order.gateway.amountPaise, currency: "INR", status: "captured", order_id: order.gateway.gatewayOrderId } } } });
    const bad = await post(raw, { "X-Razorpay-Signature": "0".repeat(64) });
    assert.equal(bad.status, 401);
    assert.equal((await bad.json()).code, "invalid_signature");
    const rejected = await mock.recorded("webhook-rejected");
    assert.deepEqual(Object.keys(rejected.at(-1)).filter((k) => !["kind", "at"].includes(k)).sort(), ["bodyBytes", "bodySha256", "signatureSha256"]);
    assert.equal((await post(raw, { "X-Razorpay-Signature": sign(raw), "X-Razorpay-Event-Id": "evt_test1" })).status, 200);
    assert.equal((await mock.api(`/api/v1/orders/${order.orderId}`, { as: "owner" })).json.status, "PAID");
    assert.equal((await post(raw, { "X-Razorpay-Signature": sign(raw), "X-Razorpay-Event-Id": "evt_test1" })).status, 200, "a repeated event is 200");
  });

  it("413 over 64 KiB, 429 with Retry-After: 60 after 30 bad signatures a minute", async () => {
    const big = JSON.stringify({ pad: "x".repeat(65 * 1024) });
    const tooLarge = await post(big, { "X-Razorpay-Signature": sign(big) });
    assert.equal(tooLarge.status, 413);
    assert.equal((await tooLarge.json()).code, "payload_too_large");
    for (let i = 0; i < 30; i++) assert.equal((await post("{}", { "X-Razorpay-Signature": "0".repeat(64) })).status, 401);
    const limited = await post("{}", { "X-Razorpay-Signature": "0".repeat(64) });
    assert.equal(limited.status, 429);
    assert.equal(limited.headers.get("retry-after"), "60");
    assert.equal((await limited.json()).code, "rate_limited");
  });

  it("an Idempotency-Key reused for another purchase is 409; a malformed one is 400", async () => {
    const headers = { "Idempotency-Key": "reuse-key-1" };
    const first = await mock.api("/api/v1/checkout", { method: "POST", as: "owner", headers, body: { packageCode: "BOOST_LOCALITY", listingId: "b1r3h5r3" } });
    assert.equal(first.status, 201);
    const same = await mock.api("/api/v1/checkout", { method: "POST", as: "owner", headers, body: { packageCode: "BOOST_LOCALITY", listingId: "b1r3h5r3" } });
    assert.equal(same.json.orderId, first.json.orderId);
    const other = await mock.api("/api/v1/checkout", { method: "POST", as: "owner", headers, body: { packageCode: "LISTING_5" } });
    assert.equal(other.status, 409);
    assert.equal(other.json.code, "idempotency_key_reused");
    const malformed = await mock.api("/api/v1/checkout", { method: "POST", as: "owner", headers: { "Idempotency-Key": "x".repeat(129) }, body: { packageCode: "LISTING_5" } });
    assert.equal(malformed.status, 400);
  });

  it("the order-expiry job answers 202 {job, expired}", async () => {
    const r = await mock.api("/api/v1/admin/billing/jobs/order-expiry/run", { method: "POST", as: "admin" });
    assert.equal(r.status, 202);
    assert.equal(r.json.job, "order-expiry");
    assert.ok(Number.isInteger(r.json.expired) && r.json.expired >= 0);
  });
});
