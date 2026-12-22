// The backend's final API changes the web follows (fe2-to-qa2 "mock follow-ups", 72eb323, DEC-96, DEC-99,
// DEC-100): publish checks per field and on restore, review-hold pauses and their credit notes, the admin
// cancel reason, one retry per order, and GA's client id only when the browser sends one.
import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { istDay, addDays } from "../lib/util.mjs";
import { startTestMock } from "./helpers.mjs";

const mock = startTestMock();
beforeEach(() => mock.reset());

const CONTACT = "Contact details can't go in the description. Seekers reach you through Nivas.";
const home = {
  title: "Bright 2 BHK near the metro", description: "Two bedrooms and two bathrooms, a balcony and covered parking.",
  listingType: "RENT", propertyType: "APARTMENT", price: 33000, bedrooms: 2, bathrooms: 2, carpetAreaSqft: 870,
  city: "Hyderabad", state: "Telangana", localitySlug: "hyderabad-kondapur", images: [{ url: "https://images.unsplash.com/photo-1.jpg" }],
};
const post = (body, as = "owner2") => mock.api("/api/v1/properties", { method: "POST", body, as });
const put = (id, body, as = "owner2") => mock.api(`/api/v1/properties/${id}`, { method: "PUT", body, as });
const manage = async (id, as = "owner2") => (await mock.api(`/api/v1/properties/${id}/manage`, { as })).json;
const admin = (path, body) => mock.api(`/api/v1/admin${path}`, { method: "POST", as: "admin", body });

describe("publish checks (PublishChecks at 72eb323, DEC-99 a, c)", () => {
  it("contact details are refused on the field they are in: title, description, or a photo's caption", async () => {
    const fields = async (body) => {
      const r = await post({ ...home, ...body });
      assert.equal(r.status, 400);
      assert.equal(r.json.code, "validation_failed");
      assert.equal(r.json.detail, CONTACT);
      for (const e of r.json.errors) assert.equal(e.message, CONTACT);
      return r.json.errors.map((e) => `${e.field}:${e.code}`);
    };
    assert.deepEqual(await fields({ title: "2 BHK, call 98765 43210" }), ["title:contact_details_in_text"]);
    assert.deepEqual(await fields({ description: "Mail owner@example.com" }), ["description:contact_details_in_text"]);
    assert.deepEqual(await fields({ images: [{ url: "https://images.unsplash.com/a.jpg" }, { url: "https://images.unsplash.com/b.jpg", caption: "Call 98765 43210" }] }),
      ["images[1].caption:contact_details_in_text"]);
  });

  it("duplicate_own_listing is form-level (field `listing`): same locality, type, BHK and a price within 5 %", async () => {
    assert.equal((await post(home)).status, 201);
    const twin = await post({ ...home, title: "Another title", price: 34500 });
    assert.equal(twin.status, 400);
    assert.equal(twin.json.detail, "You already have this home live.");
    assert.deepEqual(twin.json.errors, [{ field: "listing", code: "duplicate_own_listing", message: "You already have this home live." }]);
    assert.equal((await post({ ...home, price: 36000 })).status, 201, "over 5 % apart");
    assert.equal((await post({ ...home, bedrooms: 3 })).status, 201, "another BHK");
    assert.equal((await post(home, "agent")).status, 201, "another seller");
    assert.equal((await post({ ...home, localitySlug: null })).status, 201, "no locality: not compared");
  });

  it("a refused edit of a live listing leaves it as it was; a held listing may be edited freely", async () => {
    const { id, ref } = (await post(home)).json;
    const refused = await put(id, { ...home, description: "Call me on 98765 43210" });
    assert.equal(refused.status, 400);
    assert.equal((await manage(id)).description, home.description);
    await mock.api(`/__listings/${ref}`, { method: "PATCH", body: { status: "PENDING_REVIEW" } });
    assert.equal((await put(id, { ...home, description: "Call me on 98765 43210" })).status, 200);
  });

  it("restore re-runs the checks: 409 publish_check_failed with the checks, nothing changes until it passes", async () => {
    const { id, ref } = (await post(home)).json;
    assert.equal((await admin(`/listings/${id}/restore`)).json.code, "conflict", "a live listing has nothing to restore");
    await admin(`/listings/${id}/takedown`, { reasonCode: "MISLEADING", note: "mock test" });
    assert.equal((await put(id, { ...home, description: "WhatsApp 98765 43210" })).status, 200, "a taken-down listing may be edited");
    const blocked = await admin(`/listings/${id}/restore`);
    assert.equal(blocked.status, 409);
    assert.equal(blocked.json.code, "publish_check_failed");
    assert.deepEqual(blocked.json.errors, [{ field: "description", code: "contact_details_in_text", message: CONTACT }]);
    assert.equal((await mock.api(`/api/v1/seo/listings/${ref}`)).status, 410);
    await put(id, home);
    assert.equal((await admin(`/listings/${id}/restore`)).status, 200);
    assert.equal((await mock.api(`/api/v1/seo/listings/${ref}`)).status, 200);
  });

  it("restore returns a sold home as sold, without the checks: it does not come back to the site", async () => {
    const { id, ref } = (await post(home)).json;
    assert.equal((await mock.api(`/api/v1/properties/${id}/status`, { method: "PATCH", as: "owner2", body: { status: "SOLD", reason: "SOLD_HERE" } })).status, 200);
    const sold = await manage(id);
    await admin(`/listings/${id}/takedown`, { reasonCode: "MISLEADING", note: "mock test" });
    await admin(`/listings/${id}/takedown`, { reasonCode: "FRAUD", note: "a second takedown keeps what the first one found" });
    await put(id, { ...home, description: "WhatsApp 98765 43210" });
    const restored = await admin(`/listings/${id}/restore`);
    assert.equal(restored.status, 200);
    assert.equal(restored.json.status, "SOLD");
    const after = await manage(id);
    assert.deepEqual([after.status, after.closedAt, after.closedReason], ["SOLD", sold.closedAt, "SOLD_HERE"]);
    assert.equal((await mock.api(`/api/v1/seo/listings/${ref}`)).status, 410);
  });

  it("dismissing the reports of a held listing puts it back live, so the checks run first", async () => {
    const { id, ref } = (await post(home)).json;
    await mock.api(`/api/v1/properties/${id}/reports`, { method: "POST", body: { reason: "WRONG_PRICE" } });
    await mock.api(`/__listings/${ref}`, { method: "PATCH", body: { status: "PENDING_REVIEW" } });
    await put(id, { ...home, images: [{ url: "https://images.unsplash.com/a.jpg", caption: "Visit nivas-owner.example or call 98765 43210" }] });
    const blocked = await admin(`/listings/${id}/reports/dismiss`, { note: "not founded" });
    assert.equal(blocked.status, 409);
    assert.equal(blocked.json.code, "publish_check_failed");
    assert.equal(blocked.json.errors[0].field, "images[0].caption");
    const open = (await mock.api("/api/v1/admin/listing-reports?status=OPEN", { as: "admin" })).json.content;
    assert.ok(open.some((r) => r.listingId === id), "the reports stay open");
    await put(id, home);
    assert.equal((await admin(`/listings/${id}/reports/dismiss`, { note: "not founded" })).status, 204);
    assert.equal((await manage(id)).status, "ACTIVE");
  });

  it("publishing through the status change runs the checks too, and a held or taken-down listing is 409", async () => {
    const { id, ref } = (await post(home)).json;
    await mock.api(`/api/v1/properties/${id}/status`, { method: "PATCH", as: "owner2", body: { status: "DRAFT" } });
    await put(id, { ...home, images: [{ url: "https://images.unsplash.com/a.jpg", caption: "Call 98765 43210" }] });
    const refused = await mock.api(`/api/v1/properties/${id}/status`, { method: "PATCH", as: "owner2", body: { status: "ACTIVE" } });
    assert.equal(refused.status, 400);
    assert.equal(refused.json.errors[0].field, "images[0].caption");
    await put(id, home);
    assert.equal((await mock.api(`/api/v1/properties/${id}/status`, { method: "PATCH", as: "owner2", body: { status: "ACTIVE" } })).status, 200);
    await mock.api(`/__listings/${ref}`, { method: "PATCH", body: { status: "PENDING_REVIEW" } });
    assert.equal((await mock.api(`/api/v1/properties/${id}/status`, { method: "PATCH", as: "owner2", body: { status: "ACTIVE" } })).status, 409);
  });
});

/** A run listing with a paid SEARCH_TOP boost: {listing, order}. */
async function boosted(as = "owner2") {
  const r0 = await post({ ...home, price: 45000 }, as);
  assert.equal(r0.status, 201, JSON.stringify(r0.json));
  const listing = r0.json;
  const r = await mock.api("/api/v1/checkout", { method: "POST", as, body: { packageCode: "BOOST_SEARCH", listingId: listing.id } });
  assert.equal(r.status, 201);
  await mock.api("/__checkout/capture", { method: "POST", body: { gatewayOrderId: r.json.gateway.gatewayOrderId } });
  const order = (await mock.api(`/api/v1/orders/${r.json.orderId}`, { as })).json;
  assert.equal(order.status, "PAID");
  return { listing, order };
}

describe("review holds pause boosts (DEC-96, DEC-100 a)", () => {
  it("a held listing's placement stays LIVE with pausedFrom; restore credits the held days as REVIEW_HOLD", async () => {
    const { listing, order } = await boosted();
    assert.equal(order.placements[0].pausedFrom, null, "always sent, null when not paused");
    // Bought five days ago, held for the last two.
    await mock.api(`/__placements/${order.placements[0].placementId}`, { method: "PATCH", body: { startsOn: addDays(istDay(), -5) } });
    const heldSince = addDays(istDay(), -2);
    await mock.api(`/__listings/${listing.ref}`, { method: "PATCH", body: { status: "PENDING_REVIEW", heldSince } });
    const paused = (await mock.api(`/api/v1/orders/${order.id}`, { as: "owner2" })).json;
    assert.equal(paused.placements[0].status, "LIVE");
    assert.equal(paused.placements[0].pausedFrom, heldSince);
    assert.deepEqual(paused.creditNotes, []);
    assert.equal((await admin(`/listings/${listing.id}/restore`)).status, 200);
    const restored = (await mock.api(`/api/v1/orders/${order.id}`, { as: "owner2" })).json;
    assert.equal(restored.placements[0].pausedFrom, null);
    assert.equal(restored.creditNotes.length, 1);
    const note = restored.creditNotes[0];
    assert.equal(note.reason, "REVIEW_HOLD");
    assert.equal(note.daysUnused, 2);
    assert.equal(note.placementId, order.placements[0].placementId);
    assert.ok(note.totalPaise > 0);
    assert.match(note.number, /^NIVCN\/2026-27\/\d{6}$/);
    assert.equal(note.amount, note.totalPaise / 100, "amount in rupees beside the paise (be2 79c4126)");
    assert.deepEqual(Object.keys(note).slice(7, 10), ["currency", "amount", "totalPaise"]);
  });

  it("a same-day hold and restore credits nothing; a hold by reports pauses too", async () => {
    const { listing, order } = await boosted();
    await mock.api(`/__listings/${listing.ref}`, { method: "PATCH", body: { status: "PENDING_REVIEW" } });
    assert.equal((await mock.api(`/api/v1/orders/${order.id}`, { as: "owner2" })).json.placements[0].pausedFrom, istDay());
    await admin(`/listings/${listing.id}/restore`);
    assert.deepEqual((await mock.api(`/api/v1/orders/${order.id}`, { as: "owner2" })).json.creditNotes, []);
  });

  it("closing a held listing releases its boost, credited from the first held day", async () => {
    const { listing, order } = await boosted();
    await mock.api(`/__listings/${listing.ref}`, { method: "PATCH", body: { status: "PENDING_REVIEW", heldSince: addDays(istDay(), -3) } });
    await admin(`/listings/${listing.id}/takedown`, { reasonCode: "FRAUD" });
    const after = (await mock.api(`/api/v1/orders/${order.id}`, { as: "owner2" })).json;
    assert.equal(after.placements[0].status, "RELEASED");
    assert.equal(after.placements[0].releaseReason, "LISTING_CLOSED");
    assert.equal(after.placements[0].releasedOn, istDay());
    assert.equal(after.creditNotes[0].reason, "LISTING_CLOSED");
    // Held days before the period started do not count: from the start, all booked days are credited.
    assert.equal(after.creditNotes[0].daysUnused, after.creditNotes[0].daysBooked);
  });
});

describe("admin placement cancel needs a reason (DEC-92 f, DEC-100 b)", () => {
  it("no body, {} or a blank reason is 400; with a reason the placement is released and credited", async () => {
    const { order } = await boosted();
    const id = order.placements[0].placementId;
    const noBody = await mock.api(`/api/v1/admin/placements/${id}/cancel`, { method: "POST", as: "admin" });
    assert.equal(noBody.status, 400);
    assert.equal(noBody.json.code, "malformed_body");
    for (const body of [{}, { reason: "   " }, { reason: "x".repeat(501) }]) {
      const r = await admin(`/placements/${id}/cancel`, body);
      assert.equal(r.status, 400, JSON.stringify(body).slice(0, 40));
      assert.equal(r.json.code, "validation_failed");
      assert.equal(r.json.errors[0].field, "reason");
    }
    assert.equal((await admin(`/placements/${id}/cancel`, { reason: "Test teardown" })).status, 204);
    const after = (await mock.api(`/api/v1/orders/${order.id}`, { as: "owner2" })).json;
    assert.equal(after.placements[0].status, "RELEASED");
    assert.equal(after.placements[0].releaseReason, "ADMIN_CANCELLED");
    assert.equal(after.creditNotes[0].reason, "ADMIN_CANCELLED");
    assert.equal((await mock.recorded("placement-cancel"))[0].reason, "Test teardown");
  });
});

describe("retry and GA's client id (B2-W2-1, BE2-26, BE1-20)", () => {
  let prices = 40000;
  /** An order of owner2's for a boost on a new listing, left PENDING or made FAILED at the gateway. */
  const unpaid = async (fail) => {
    prices += 5000; // never within 5 % of the last one
    const listing = (await post({ ...home, price: prices })).json;
    const r = (await mock.api("/api/v1/checkout", { method: "POST", as: "owner2", body: { packageCode: "BOOST_SEARCH", listingId: listing.id, analytics: { gaClientId: "1234567890.1797433200" } } })).json;
    if (fail) await mock.api("/__checkout/fail", { method: "POST", body: { gatewayOrderId: r.gateway.gatewayOrderId } });
    return r.orderId;
  };

  it("retrying a FAILED order cancels it as \"retried\"; a second retry is 409 order_not_retryable", async () => {
    const failed = await unpaid(true);
    const retried = await mock.api(`/api/v1/orders/${failed}/retry`, { method: "POST", as: "owner2" });
    assert.equal(retried.status, 201);
    const old = (await mock.api(`/api/v1/orders/${failed}`, { as: "owner2" })).json;
    assert.equal(old.status, "CANCELLED");
    assert.equal(old.failureReason, "retried");
    assert.equal((await mock.api(`/api/v1/orders/${retried.json.orderId}`, { as: "owner2" })).json.retryOf, failed);
    assert.equal((await mock.recorded("checkout")).at(-1).gaClientId, "1234567890.1797433200", "the retry keeps the consented id");
    const again = await mock.api(`/api/v1/orders/${failed}/retry`, { method: "POST", as: "owner2" });
    assert.equal(again.status, 409);
    assert.equal(again.json.code, "order_not_retryable");
  });

  it("a retry the checkout refuses changes nothing; a CANCELLED order stays CANCELLED with no reason", async () => {
    const pending = await unpaid(false);
    await mock.api(`/api/v1/orders/${pending}/cancel`, { method: "POST", as: "owner2" });
    assert.equal((await mock.api(`/api/v1/orders/${pending}/retry`, { method: "POST", as: "owner2" })).status, 201);
    const cancelled = (await mock.api(`/api/v1/orders/${pending}`, { as: "owner2" })).json;
    assert.equal(cancelled.status, "CANCELLED");
    assert.equal(cancelled.failureReason, null);
    const failed = await unpaid(true);
    await mock.scenario({ paidPlans: "off" });
    assert.equal((await mock.api(`/api/v1/orders/${failed}/retry`, { method: "POST", as: "owner2" })).status, 409);
    assert.equal((await mock.api(`/api/v1/orders/${failed}`, { as: "owner2" })).json.status, "FAILED");
  });

  it("keeps a GA-shaped analytics.gaClientId on checkout and on a listing create, and nothing without one", async () => {
    const listing = (await post(home)).json;
    const checkout = (body) => mock.api("/api/v1/checkout", { method: "POST", as: "owner2", body: { packageCode: "BOOST_SEARCH", listingId: listing.id, ...body } });
    await checkout({ analytics: { gaClientId: "1234567890.1797433200" } });
    await checkout({});
    await checkout({ analytics: { gaClientId: "GA1.1.not-an-id" } });
    assert.deepEqual((await mock.recorded("checkout")).map((r) => r.gaClientId), ["1234567890.1797433200", null, null]);
    await post({ ...home, price: 50000, analytics: { gaClientId: "1234567890.1797433200" } });
    assert.equal((await mock.recorded("listing_created")).at(-1).gaClientId, "1234567890.1797433200");
    assert.equal((await mock.recorded("listing_created"))[0].gaClientId, null);
    const long = await post({ ...home, price: 60000, analytics: { gaClientId: "1".repeat(65) } });
    assert.equal(long.status, 400);
    assert.equal(long.json.errors[0].field, "analytics.gaClientId");
  });
});
