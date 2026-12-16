import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ensureRequestId, requestIdFrom, serverGet, UpstreamError } from "./api";

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("NIVAS_INTERNAL_API_BASE_URL", "http://api.test/");
  vi.stubEnv("NIVAS_INTERNAL_API_KEY", "edge-key");
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });

describe("serverGet", () => {
  it("sends the edge key and request id, and no credentials", async () => {
    fetchMock.mockResolvedValue(json(200, { ok: 1 }, { "Last-Modified": "Wed, 16 Dec 2026 14:06:43 GMT" }));
    const result = await serverGet<{ ok: number }>("/api/v1/places/cities", {
      revalidate: 3600,
      tags: ["places"],
      requestId: "req-1",
    });

    expect(result).toEqual({ ok: true, data: { ok: 1 }, lastModified: "Wed, 16 Dec 2026 14:06:43 GMT" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://api.test/api/v1/places/cities");
    const headers = init?.headers as Record<string, string>;
    expect(headers["X-Nivas-Edge-Key"]).toBe("edge-key");
    expect(headers["X-Request-Id"]).toBe("req-1");
    expect(Object.keys(headers).map((key) => key.toLowerCase())).not.toContain("authorization");
    expect(Object.keys(headers).map((key) => key.toLowerCase())).not.toContain("cookie");
    expect(init?.next).toEqual({ revalidate: 3600, tags: ["places"] });
  });

  it("turns 404 and 410 into typed results", async () => {
    fetchMock.mockResolvedValueOnce(json(404, { code: "listing_not_found" }));
    expect(await serverGet("/api/v1/seo/listings/k7m2x9qa", { revalidate: 300, tags: [] })).toEqual({
      ok: false,
      status: 404,
      body: { code: "listing_not_found" },
    });

    fetchMock.mockResolvedValueOnce(json(410, { code: "listing_gone", citySlug: "bengaluru" }));
    expect(await serverGet("/api/v1/seo/listings/k7m2x9qa", { revalidate: 300, tags: [] })).toMatchObject({
      ok: false,
      status: 410,
      body: { code: "listing_gone" },
    });
  });

  it("throws UpstreamError for any other failure, never a 200", async () => {
    fetchMock.mockResolvedValueOnce(json(500, { secret: "body" }));
    await expect(serverGet("/api/v1/home", { revalidate: 60, tags: [] })).rejects.toBeInstanceOf(UpstreamError);

    fetchMock.mockRejectedValueOnce(new DOMException("The operation timed out.", "TimeoutError"));
    const error = await serverGet("/api/v1/home", { revalidate: 60, tags: [], timeoutMs: 500 }).catch((e) => e);
    expect(error).toBeInstanceOf(UpstreamError);
    expect(error.status).toBeNull();
    expect(error.message).not.toContain("secret");
  });

  it("omits the edge key when none is configured", async () => {
    vi.stubEnv("NIVAS_INTERNAL_API_KEY", "");
    fetchMock.mockResolvedValue(json(200, []));
    await serverGet("/api/v1/places/cities", { revalidate: 0, tags: [] });
    const headers = fetchMock.mock.calls[0][1]?.headers as Record<string, string>;
    expect(headers).not.toHaveProperty("X-Nivas-Edge-Key");
  });
});

describe("request ids", () => {
  it("accepts only safe ids from incoming headers", () => {
    expect(requestIdFrom(new Headers({ "x-request-id": "abc-123_x.y:z" }))).toBe("abc-123_x.y:z");
    expect(requestIdFrom(new Headers({ "x-request-id": "a b" }))).toBeUndefined();
    expect(requestIdFrom(new Headers({ "x-request-id": "x".repeat(129) }))).toBeUndefined();
    expect(requestIdFrom(new Headers())).toBeUndefined();
    expect(ensureRequestId(new Headers())).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("never forwards an unsafe id upstream", async () => {
    fetchMock.mockResolvedValue(json(200, []));
    await serverGet("/api/v1/places/cities", { revalidate: 0, tags: [], requestId: "bad\r\nX-Evil: 1" });
    const headers = fetchMock.mock.calls[0][1]?.headers as Record<string, string>;
    expect(headers).not.toHaveProperty("X-Request-Id");
  });

  it("treats an unreadable 200 body as an upstream failure", async () => {
    fetchMock.mockResolvedValue(new Response("<html>", { status: 200 }));
    await expect(serverGet("/api/v1/home", { revalidate: 0, tags: [] })).rejects.toBeInstanceOf(UpstreamError);
  });
});
