import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ALERT_UTM, clientIpFrom, redirectResponse, resolveClick, targetFor } from "./promotion-click";

const fetchMock = vi.fn<typeof fetch>();
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const click = (token: string, method = "GET") => ({ token, method, userAgent: "Mozilla/5.0", secFetchUser: "?1" });
const quiet = () => {};

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("NIVAS_INTERNAL_API_BASE_URL", "http://api.test");
  vi.stubEnv("NIVAS_INTERNAL_API_KEY", "edge-key");
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("/r/[token] (FE1-12)", () => {
  it("sends a LIVE click to the listing with exactly the alert UTMs", async () => {
    fetchMock.mockResolvedValue(json(200, { state: "LIVE", ref: "k7m2x9qa", slug: "3-bhk-house", citySlug: "bengaluru" }));
    expect(await resolveClick(click("v1.abc.def"), quiet)).toBe(
      "/properties/3-bhk-house-k7m2x9qa?utm_source=saved_search_alert&utm_medium=email&utm_campaign=alert_sponsor",
    );
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("http://api.test/api/v1/analytics/promotion-clicks");
    expect(init?.method).toBe("POST");
    expect(init?.headers).toMatchObject({ "X-Nivas-Edge-Key": "edge-key" });
    expect(JSON.parse(String(init?.body))).toEqual({ token: "v1.abc.def", userAgent: "Mozilla/5.0", secFetchUser: "?1", method: "GET" });
    expect(ALERT_UTM.split("&")).toHaveLength(3);
  });

  it("forwards HEAD as the method, so analytics records no click", async () => {
    fetchMock.mockResolvedValue(json(200, { state: "GONE", citySlug: "pune" }));
    expect(await resolveClick(click("v1.abc", "head"), quiet)).toBe("/city/pune");
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).method).toBe("HEAD");
  });

  it("goes home for a tampered, expired or unusable token without trusting any input", async () => {
    fetchMock.mockResolvedValue(json(400, { code: "invalid_token" }));
    expect(await resolveClick(click("v1.tampered"), quiet)).toBe("/");
    for (const bad of ["https://evil.example/x", "//evil.example", "a b", "", "x".repeat(1025)]) {
      expect(await resolveClick(click(bad), quiet)).toBe("/");
    }
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("only builds targets from a valid ref and slugs", () => {
    expect(targetFor({ state: "LIVE", ref: "K7M2X9QA", slug: "x", citySlug: "pune" })).toBe("/city/pune");
    expect(targetFor({ state: "LIVE", ref: "k7m2x9qa", slug: "//evil.example", citySlug: "https://evil" })).toBe("/");
    expect(targetFor({ state: "GONE", citySlug: "../admin" })).toBe("/");
    expect(targetFor(null)).toBe("/");
  });

  it("goes home when analytics fails or times out", async () => {
    fetchMock.mockResolvedValueOnce(json(503, {}));
    expect(await resolveClick(click("v1.a"), quiet)).toBe("/");
    fetchMock.mockRejectedValueOnce(Object.assign(new Error("timeout"), { name: "TimeoutError" }));
    expect(await resolveClick(click("v1.a"), quiet)).toBe("/");
  });

  it("answers a 302 with the privacy headers and a same-site Location", () => {
    const response = redirectResponse("/city/pune");
    expect(response.status).toBe(302);
    expect(response.headers.get("Location")).toBe("/city/pune");
    expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(redirectResponse("//evil.example").headers.get("Location")).toBe("/");
  });
});

describe("visitor address on the click (DEC-88, W2-QA1-BE1-2)", () => {
  it("sends the first X-Forwarded-For entry as X-Nivas-Client-Ip, with the edge key", async () => {
    fetchMock.mockResolvedValue(json(200, { state: "GONE", citySlug: "pune" }));
    await resolveClick({ ...click("v1.abc"), clientIp: clientIpFrom("203.0.113.7, 10.0.0.2") }, quiet);
    expect(fetchMock.mock.calls[0][1]?.headers).toMatchObject({ "X-Nivas-Edge-Key": "edge-key", "X-Nivas-Client-Ip": "203.0.113.7" });
  });

  it("takes only plain IPv4 or IPv6 literals", () => {
    expect(clientIpFrom("2001:db8::1")).toBe("2001:db8::1");
    expect(clientIpFrom(" 198.51.100.4 ")).toBe("198.51.100.4");
    for (const bad of [null, "", "unknown", "203.0.113.7:443", "evil.example", "203.0.113.7\r\nX-Evil: 1", "1.2.3.4.5"]) {
      expect(clientIpFrom(bad), String(bad)).toBeNull();
    }
  });

  it("sends no address header when there is none or it is not an address", async () => {
    fetchMock.mockResolvedValue(json(200, { state: "GONE", citySlug: "pune" }));
    await resolveClick(click("v1.abc"), quiet);
    await resolveClick({ ...click("v1.abc"), clientIp: "not-an-ip" }, quiet);
    for (const call of fetchMock.mock.calls) expect(call[1]?.headers).not.toHaveProperty("X-Nivas-Client-Ip");
  });
});

