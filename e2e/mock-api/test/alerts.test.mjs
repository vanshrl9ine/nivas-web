// Instant saved-search alerts (UAT-024): a listing going live notifies, in-app,
// the owners of matching INSTANT searches, and nobody else.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { startTestMock } from "./helpers.mjs";

const mock = startTestMock();

const draft = {
  title: "Alert test 2 BHK", listingType: "RENT", propertyType: "APARTMENT", price: 40000, bedrooms: 2, bathrooms: 2,
  city: "Bengaluru", localitySlug: "bengaluru-koramangala", latitude: 12.935, longitude: 77.625,
};

describe("instant saved-search alerts", () => {
  it("notify matching INSTANT searches when a listing goes live, not DAILY or non-matching ones", async () => {
    const save = (name, criteria, alertFrequency) =>
      mock.api("/api/v1/saved-searches", { method: "POST", as: "seeker-unverified", body: { name, criteria, alertFrequency } });
    assert.equal((await save("match", { city: "bengaluru", listingType: "RENT", bedrooms: [2] }, "INSTANT")).status, 201);
    assert.equal((await save("daily", { city: "bengaluru", listingType: "RENT" }, "DAILY")).status, 201);
    assert.equal((await save("other", { city: "pune", listingType: "RENT" }, "INSTANT")).status, 201);
    const before = (await mock.api("/api/v1/notifications/unread-count", { as: "seeker-unverified" })).json.count;

    const created = await mock.api("/api/v1/properties", { method: "POST", as: "owner2", body: { ...draft, images: [{ url: `${mock.url}/__img/x/1.jpg` }] } });
    assert.equal(created.status, 201, created.text);
    assert.equal(created.json.status, "ACTIVE", "a new listing is live at once (DEC-08)");

    const after = (await mock.api("/api/v1/notifications/unread-count", { as: "seeker-unverified" })).json.count;
    assert.equal(after, before + 1, "one alert: the DAILY and the Pune searches stay quiet");
    const items = (await mock.api("/api/v1/notifications", { as: "seeker-unverified" })).json;
    const list = Array.isArray(items) ? items : items.content;
    const alert = list.find((n) => n.title?.includes('"match"'));
    assert.ok(alert, JSON.stringify(list).slice(0, 300));
    assert.match(alert.link, /^\/search\?city=bengaluru&listingType=RENT&bedrooms=2$/);
    assert.equal(alert.body, draft.title);
  });
});
