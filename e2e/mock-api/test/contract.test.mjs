// Contract mode (--contract): qa1's fixture-selection rules, on a small
// fixture set written here (the real set lives in qa1's branch).
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { signToken } from "../lib/util.mjs";
import { startTestMock } from "./helpers.mjs";

const REF_A = "19574e64-c30e-413e-8464-0b9e785fc5af";
const unsub = signToken("unsub", { sid: "s1" }, 3600);
const dir = join(tmpdir(), `mock-contract-${process.pid}`);
mkdirSync(dir, { recursive: true });
const problem = (status, code) => ({ type: "about:blank", title: "x", status, detail: "x", code, timestamp: "2026-12-16T00:00:00Z" });
writeFileSync(join(dir, "3.1-test.json"), JSON.stringify({
  formatVersion: 1, section: "3.1", fixtures: {
    "cities": { request: { method: "GET", path: "/api/v1/places/cities" }, response: { status: 200, headers: { "Cache-Control": "public, max-age=3600" }, body: [{ slug: "bengaluru" }] } },
    "cities.304": { request: { method: "GET", path: "/api/v1/places/cities", headers: { "If-None-Match": "W/\"v1\"" } }, response: { status: 304, headers: {} } },
    "resolve.locality": { request: { method: "GET", path: "/api/v1/places/resolve", query: { city: "bengaluru", locality: "koramangala" } }, response: { status: 200, body: { state: "OK", which: "locality" } } },
    "resolve.city": { request: { method: "GET", path: "/api/v1/places/resolve", query: { city: "bengaluru" } }, response: { status: 200, body: { state: "OK", which: "city" } } },
    "resolve.missing": { request: { method: "GET", path: "/api/v1/places/resolve", absent: ["city"] }, response: { status: 400, body: problem(400, "invalid_parameter") } },
  },
}));
writeFileSync(join(dir, "3.2-test.json"), JSON.stringify({
  formatVersion: 1, section: "3.2", fixtures: {
    "detail": { request: { method: "GET", path: `/api/v1/properties/${REF_A}` }, response: { status: 200, body: { id: REF_A } } },
    "mine": { request: { method: "GET", path: "/api/v1/properties/mine", auth: "S" }, response: { status: 200, body: { content: [] } } },
    "admin": { request: { method: "GET", path: "/api/v1/admin/moderation/queue", auth: "A" }, response: { status: 200, body: { content: [] } } },
    "report.accepted": { requestShape: "ReportRequest", request: { method: "POST", path: `/api/v1/properties/${REF_A}/reports`, body: { reason: "OTHER" } }, response: { status: 202 } },
    "report.invalid": { request: { method: "POST", path: `/api/v1/properties/${REF_A}/reports` }, response: { status: 400, body: problem(400, "validation_failed") } },
    "report.rate_limited": { scenario: "report.rate_limited", request: { method: "POST", path: `/api/v1/properties/${REF_A}/reports` }, response: { status: 429, body: problem(429, "rate_limited") } },
    "unsub.preview": { request: { method: "GET", path: "/api/v1/saved-searches/unsubscribe/preview", query: { t: unsub } }, response: { status: 200, body: { searchName: "x" } } },
    "unsub.invalid": { scenario: "unsub.invalid", request: { method: "GET", path: "/api/v1/saved-searches/unsubscribe/preview", query: { t: "garbage" } }, response: { status: 400, body: problem(400, "invalid_token") } },
    "click": { request: { method: "POST", path: "/api/v1/analytics/promotion-clicks", auth: "edge" }, response: { status: 200, body: { state: "GONE" } } },
    "login": { request: { method: "POST", path: "/api/v1/auth/login", body: { email: "x", password: "y" } }, response: { status: 200, body: { accessToken: "a", refreshToken: "r" } } },
    "csv": { request: { method: "GET", path: "/api/v1/leads/export.csv" }, response: { status: 200, headers: { "Content-Type": "text/csv" }, body: "a,b\n" } },
  },
}));

describe("contract mode", () => {
  const mock = startTestMock({ contract: dir });

  it("serves the fixture with its headers, X-Robots-Tag, and the conditional variant", async () => {
    const r = await mock.api("/api/v1/places/cities");
    assert.deepEqual(r.json, [{ slug: "bengaluru" }]);
    assert.equal(r.headers.get("cache-control"), "public, max-age=3600");
    assert.equal(r.headers.get("x-robots-tag"), "noindex");
    assert.equal((await mock.api("/api/v1/places/cities", { headers: { "If-None-Match": "W/\"v1\"" } })).status, 304);
    assert.equal((await mock.api("/api/v1/places/cities", { headers: { "If-None-Match": "W/\"other\"" } })).status, 200);
  });

  it("picks the most specific query and honours absent parameters", async () => {
    assert.equal((await mock.api("/api/v1/places/resolve?city=bengaluru&locality=koramangala")).json.which, "locality");
    assert.equal((await mock.api("/api/v1/places/resolve?city=bengaluru")).json.which, "city");
    assert.equal((await mock.api("/api/v1/places/resolve")).json.code, "invalid_parameter");
    assert.equal((await mock.api("/api/v1/places/resolve?city=pune")).status, 404);
  });

  it("applies auth by role from the fixture sign-in token", async () => {
    assert.equal((await mock.api("/api/v1/properties/mine")).status, 401);
    const login = await mock.api("/api/v1/auth/login", { method: "POST", body: { email: "owner@nivas.demo", password: "y" } });
    assert.equal(login.json.accessToken, "fixture.owner");
    const owner = { Authorization: "Bearer fixture.owner" };
    assert.equal((await mock.api("/api/v1/properties/mine", { headers: owner })).status, 200);
    assert.equal((await mock.api("/api/v1/admin/moderation/queue", { headers: owner })).json.code, "forbidden");
    assert.equal((await mock.api("/api/v1/admin/moderation/queue", { headers: { Authorization: "Bearer fixture.admin" } })).status, 200);
  });

  it("an id-like path stands in only for authorisation; /internal is 404", async () => {
    assert.equal((await mock.api("/api/v1/properties/0a1b2c3d-0000-4000-8000-000000000000")).json.code, "not_found");
    assert.equal((await mock.api("/internal/listings/x")).status, 404);
    assert.equal((await mock.api("/api/v1/nope")).status, 404);
  });

  it("checks the request body shape, and reaches scenarios only by X-Nivas-Fixture", async () => {
    const path = `/api/v1/properties/${REF_A}/reports`;
    assert.equal((await mock.api(path, { method: "POST", body: { reason: "WRONG_PRICE" } })).status, 202);
    assert.equal((await mock.api(path, { method: "POST", body: { reason: "NOPE" } })).json.code, "validation_failed");
    assert.equal((await mock.api(path, { method: "POST", body: { reason: "OTHER" }, headers: { "X-Nivas-Fixture": "report.rate_limited" } })).status, 429);
  });

  it("a token that does not verify selects the invalid_token fixture", async () => {
    assert.equal((await mock.api(`/api/v1/saved-searches/unsubscribe/preview?t=${unsub}`)).status, 200);
    const forged = `${unsub.slice(0, -3)}abc`;
    assert.equal((await mock.api(`/api/v1/saved-searches/unsubscribe/preview?t=${forged}`)).json.code, "invalid_token");
    const wrongPurpose = signToken("promo", { p: "x" }, 3600);
    assert.equal((await mock.api(`/api/v1/saved-searches/unsubscribe/preview?t=${wrongPurpose}`)).json.code, "invalid_token");
  });

  it("edge fixtures need X-Nivas-Edge-Key; string bodies are sent as they are", async () => {
    assert.equal((await mock.api("/api/v1/analytics/promotion-clicks", { method: "POST", body: { token: "x" } })).status, 401);
    assert.equal((await mock.api("/api/v1/analytics/promotion-clicks", { method: "POST", body: { token: "x" }, headers: { "X-Nivas-Edge-Key": "any" } })).status, 200);
    const csv = await mock.api("/api/v1/leads/export.csv");
    assert.equal(csv.text, "a,b\n");
    assert.equal(csv.headers.get("content-type"), "text/csv");
  });

  it("control routes still work", async () => {
    assert.equal((await mock.api("/__health")).json.ok, true);
    const rows = await mock.recorded("request");
    assert.ok(rows.some((r) => r.path === "/api/v1/places/cities"));
  });
});
