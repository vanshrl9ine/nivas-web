import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ensureRequestId,
  getCityHome,
  getListing,
  getNearbyLocalities,
  getSearchStats,
  relaxationsFor,
  getSimilar,
  getSitemapBuckets,
  getPlace,
  requestIdFrom,
  ServerConfigError,
  searchListings,
  serverGet,
  UpstreamError,
} from "./api";
import { searchPathFor, searchQuery } from "@/lib/seo/urls";

import { assertServerEnv } from "./upstream";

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
  it("sends the edge key and no credentials", async () => {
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
    // A cached read carries no request id (B-1, see below).
    expect(headers).not.toHaveProperty("X-Request-Id");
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

describe("wave-0 review fixes", () => {
  it("keeps request ids out of cached reads, so the data cache key is stable (B-1)", async () => {
    fetchMock.mockImplementation(async () => json(200, []));
    await serverGet("/api/v1/home", { revalidate: 300, tags: [], requestId: "a" });
    await serverGet("/api/v1/home", { revalidate: 300, tags: [], requestId: "b" });
    expect(fetchMock.mock.calls[0][1]?.headers).toEqual(fetchMock.mock.calls[1][1]?.headers);
    expect(fetchMock.mock.calls[0][1]?.headers).not.toHaveProperty("X-Request-Id");

    await serverGet("/api/v1/home", { revalidate: 0, tags: [], requestId: "c" });
    expect(fetchMock.mock.calls[2][1]?.headers).toHaveProperty("X-Request-Id", "c");
  });

  it("answers junk segments with a 404 without calling the API (B-2)", async () => {
    for (const city of ["a_b", "", "foo%20bar", "Foo Bar", "Bengaluru", "-x"]) {
      expect(await getPlace(city)).toEqual({ ok: false, status: 404 });
    }
    expect(await getPlace("bengaluru", "x_y")).toEqual({ ok: false, status: 404 });
    for (const ref of ["K7M2X9QA", "k7m2x9qi", "", "../x"]) {
      expect(await getListing(ref)).toEqual({ ok: false, status: 404 });
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("maps a 400 invalid_parameter on a segment getter to a 404 (B-2)", async () => {
    fetchMock.mockResolvedValue(json(400, { code: "invalid_parameter" }));
    expect(await getPlace("zz-nowhere", "x")).toEqual({ ok: false, status: 404 });
    // Other callers still treat a 400 as an upstream failure.
    await expect(serverGet("/api/v1/search?x=1", { revalidate: 0, tags: [] })).rejects.toBeInstanceOf(UpstreamError);
  });

  it("never follows redirects, so the edge key stays with our API (S-5)", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 302, headers: { Location: "https://evil.test/" } }));
    await expect(serverGet("/api/v1/home", { revalidate: 0, tags: [] })).rejects.toBeInstanceOf(UpstreamError);
    expect(fetchMock.mock.calls[0][1]?.redirect).toBe("manual");
  });

  it("refuses to run in production without the API base or the edge key, naming only the variable (S-6)", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("NIVAS_ENV", "production");
    vi.stubEnv("NIVAS_INTERNAL_API_KEY", "");
    const error = await serverGet("/api/v1/home", { revalidate: 0, tags: [] }).catch((e) => e);
    expect(error).toBeInstanceOf(ServerConfigError);
    expect(error.message).toContain("NIVAS_INTERNAL_API_KEY");
    expect(error.message).not.toContain("api.test");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(() => assertServerEnv({ NIVAS_ENV: "production", NIVAS_INTERNAL_API_BASE_URL: "http://gw", NIVAS_INTERNAL_API_KEY: "k" })).not.toThrow();
    expect(() => assertServerEnv({ NIVAS_ENV: "staging" })).not.toThrow();
    errors.mockRestore();
  });
});

describe("hub getters (FE1-05)", () => {
  it("reads a city home by slug and 404s a non-slug without a call", async () => {
    fetchMock.mockResolvedValue(json(200, { city: { slug: "mumbai", name: "Mumbai" }, takeover: false, sections: [] }));
    const result = await getCityHome("mumbai");
    expect(result.ok).toBe(true);
    expect(String(fetchMock.mock.calls[0][0])).toBe("http://api.test/api/v1/home/mumbai");
    expect(await getCityHome("Mumbai/../x")).toEqual({ ok: false, status: 404 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("sends search criteria as repeated query keys, cached and anonymous", async () => {
    fetchMock.mockResolvedValue(json(200, { results: { content: [] }, facets: {}, priceStats: null, tookMillis: 1 }));
    await searchListings({ city: "bengaluru", listingType: "RENT", bedrooms: [4, 5], size: 1 });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("http://api.test/api/v1/search?city=bengaluru&listingType=RENT&bedrooms=4&bedrooms=5&size=1");
    expect(init?.headers).not.toHaveProperty("Authorization");
    expect((init as RequestInit & { next?: { revalidate?: number } }).next?.revalidate).toBe(300);
  });

  it("follows the bucket cursor to the last page", async () => {
    const b = (citySlug: string) => ({ citySlug, count: 1 });
    fetchMock
      .mockResolvedValueOnce(json(200, { buckets: [b("pune")], after: "c/1" }))
      .mockResolvedValueOnce(json(200, { buckets: [b("goa")], after: null }));
    const buckets = await getSitemapBuckets();
    expect(buckets.map((x) => x.citySlug)).toEqual(["pune", "goa"]);
    expect(String(fetchMock.mock.calls[1][0])).toBe("http://api.test/api/v1/seo/sitemap/buckets?after=c%2F1");
  });
});

describe("getSitemapBuckets failures (W1-FE1-8)", () => {
  it("throws instead of returning a partial roll-up when a page fails", async () => {
    fetchMock
      .mockResolvedValueOnce(json(200, { buckets: [{ citySlug: "pune", count: 1 }], after: "c/1" }))
      .mockResolvedValueOnce(json(404, { code: "not_found" }));
    await expect(getSitemapBuckets()).rejects.toBeInstanceOf(UpstreamError);
  });
});

describe("getSimilar (FE1-11)", () => {
  it("asks for 8 similar homes with a 1 s budget, and skips non-ids", async () => {
    fetchMock.mockResolvedValue(json(200, [{ id: "a" }]));
    const id = "926C77AA-7754-498B-AECB-9AE8EFF2045C";
    expect(await getSimilar(id)).toEqual([{ id: "a" }]);
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "http://api.test/api/v1/properties/926c77aa-7754-498b-aecb-9ae8eff2045c/similar?size=8",
    );
    expect(await getSimilar("../x")).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("throws on an upstream failure so the rail is left out", async () => {
    fetchMock.mockResolvedValue(json(500, {}));
    await expect(getSimilar("926c77aa-7754-498b-aecb-9ae8eff2045c")).rejects.toBeInstanceOf(UpstreamError);
  });
});

describe("guide data (FE1-14)", () => {
  it("asks stats by canonical city and locality slug, and nothing for junk slugs", async () => {
    fetchMock.mockResolvedValue(json(200, { asOf: "2026-12-17" }));
    expect(await getSearchStats("bengaluru", "bengaluru-koramangala")).toEqual({ asOf: "2026-12-17" });
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "http://api.test/api/v1/search/stats?citySlug=bengaluru&localitySlug=bengaluru-koramangala",
    );
    expect(await getSearchStats("../x")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("answers null for an unknown place and throws on failure", async () => {
    fetchMock.mockResolvedValueOnce(json(404, { code: "place_not_found" }));
    expect(await getSearchStats("atlantis")).toBeNull();
    fetchMock.mockResolvedValueOnce(json(500, {}));
    await expect(getSearchStats("pune")).rejects.toBeInstanceOf(UpstreamError);
  });

  it("asks for six nearby localities", async () => {
    fetchMock.mockResolvedValue(json(200, [{ slug: "bengaluru-hsr-layout" }]));
    expect(await getNearbyLocalities("bengaluru-koramangala")).toEqual([{ slug: "bengaluru-hsr-layout" }]);
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      "http://api.test/api/v1/search/nearby-localities?localitySlug=bengaluru-koramangala&size=6",
    );
  });
});

describe("searchQuery (FE1-13)", () => {
  it("always carries the owner filter of a by-owner landing", () => {
    const query = searchQuery({ city: "bengaluru", listingType: "RENT", sellerType: "OWNER" });
    expect(query.getAll("sellerType")).toEqual(["OWNER"]);
    expect(searchQuery({ city: "bengaluru" }).has("sellerType")).toBe(false);
    expect(searchPathFor({ city: "Pune", sellerType: "OWNER" })).toContain("sellerType=OWNER");
  });
});

describe("relaxationsFor (FE1-16)", () => {
  it("asks without paging or sort, keeping the owner filter", async () => {
    fetchMock.mockResolvedValue(json(200, { total: 0, removeFilters: [], widenBudget: null, nearbyLocalities: [] }));
    await relaxationsFor({ city: "pune", listingType: "RENT", sellerType: "OWNER", page: 3, size: 20, sort: "NEWEST" });
    const url = new URL(String(fetchMock.mock.calls[0][0]));
    expect(url.pathname).toBe("/api/v1/search/relaxations");
    expect(url.searchParams.get("sellerType")).toBe("OWNER");
    expect(url.searchParams.has("page")).toBe(false);
    expect(url.searchParams.has("sort")).toBe(false);
  });
});
