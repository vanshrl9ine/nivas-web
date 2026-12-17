import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GONE_TTL_MS, LIVE_TTL_MS, ResolveCache, resolveListing } from "./resolve-cache";

const fetchMock = vi.fn<typeof fetch>();
const warn = vi.fn<(message: string) => void>();

const LIVE = {
  state: "LIVE",
  id: "19574e64-c30e-413e-8464-0b9e785fc5af",
  ref: "k7m2x9qa",
  slug: "3-bhk-independent-house-for-sale-in-koramangala-bengaluru",
  citySlug: "bengaluru",
  localityUrlSlug: "koramangala",
  listingType: "SALE",
  propertyType: "INDEPENDENT_HOUSE",
  bedrooms: 3,
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("NIVAS_INTERNAL_API_BASE_URL", "http://api.test");
  vi.stubEnv("NIVAS_INTERNAL_API_KEY", "edge-key");
});

afterEach(() => {
  fetchMock.mockReset();
  warn.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("ResolveCache", () => {
  it("bounds a hidden listing's readable time: LIVE at most 60 s, NOT_FOUND kept like GONE (DEC-102)", () => {
    expect(LIVE_TTL_MS).toBeLessThanOrEqual(60_000);
    let now = 0;
    const cache = new ResolveCache({ now: () => now });
    cache.set("live", LIVE as never);
    cache.set("hidden", { state: "NOT_FOUND" });
    now = 60_000;
    expect(cache.get("live")).toBeUndefined();
    expect(cache.get("hidden")).toEqual({ state: "NOT_FOUND" });
    now = GONE_TTL_MS;
    expect(cache.get("hidden")).toBeUndefined();
  });

  it("keeps LIVE 60 s and GONE/NOT_FOUND 300 s", () => {
    let now = 0;
    const cache = new ResolveCache({ now: () => now });
    cache.set("a", { state: "NOT_FOUND" });
    cache.set("b", LIVE as never);
    now = LIVE_TTL_MS;
    expect(cache.get("b")).toBeUndefined();
    expect(cache.get("a")).toEqual({ state: "NOT_FOUND" });
    now = GONE_TTL_MS;
    expect(cache.get("a")).toBeUndefined();
  });

  it("evicts the least recently used entry", () => {
    const cache = new ResolveCache({ maxEntries: 2 });
    cache.set("a", { state: "NOT_FOUND" });
    cache.set("b", { state: "NOT_FOUND" });
    cache.get("a");
    cache.set("c", { state: "NOT_FOUND" });
    expect(cache.get("b")).toBeUndefined();
    expect(cache.get("a")).toBeDefined();
    expect(cache.size).toBe(2);
  });
});

describe("resolveListing", () => {
  it("calls the resolver with the edge key and a 500 ms budget, without following redirects", async () => {
    fetchMock.mockResolvedValue(json(200, LIVE));
    const cache = new ResolveCache();
    expect(await resolveListing({ ref: "k7m2x9qa" }, { cache, requestId: "r1", warn })).toEqual(LIVE);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://api.test/api/v1/seo/listings/resolve?ref=k7m2x9qa");
    expect((init?.headers as Record<string, string>)["X-Nivas-Edge-Key"]).toBe("edge-key");
    expect(init?.redirect).toBe("manual");
    expect(init?.signal).toBeInstanceOf(AbortSignal);

    // Cached: no second call.
    await resolveListing({ ref: "k7m2x9qa" }, { cache, warn });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("warms the ref when resolving a legacy id", async () => {
    fetchMock.mockResolvedValue(json(200, LIVE));
    const cache = new ResolveCache();
    await resolveListing({ id: LIVE.id }, { cache, warn });
    expect(fetchMock.mock.calls[0][0]).toBe(`http://api.test/api/v1/seo/listings/resolve?id=${LIVE.id}`);
    expect(cache.get("ref:k7m2x9qa")).toEqual(LIVE);
  });

  it("maps 404 and 400 to NOT_FOUND, and never calls for a malformed key", async () => {
    fetchMock.mockResolvedValueOnce(json(404, { code: "listing_not_found" }));
    expect(await resolveListing({ ref: "dr4ft001" }, { cache: new ResolveCache(), warn })).toEqual({
      state: "NOT_FOUND",
    });
    expect(await resolveListing({ ref: "K7M2X9QA" }, { cache: new ResolveCache(), warn })).toEqual({
      state: "NOT_FOUND",
    });
    expect(await resolveListing({ id: "nope" }, { cache: new ResolveCache(), warn })).toEqual({ state: "NOT_FOUND" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("returns null on a timeout, a 5xx, a redirect or an unsafe body, and caches none of them", async () => {
    const cache = new ResolveCache();
    fetchMock.mockRejectedValueOnce(new DOMException("timed out", "TimeoutError"));
    expect(await resolveListing({ ref: "k7m2x9qa" }, { cache, warn })).toBeNull();
    expect(warn.mock.calls[0][0]).toMatch(/timeout/);

    fetchMock.mockResolvedValueOnce(json(503, {}));
    expect(await resolveListing({ ref: "k7m2x9qa" }, { cache, warn })).toBeNull();

    fetchMock.mockResolvedValueOnce(new Response(null, { status: 302, headers: { Location: "https://x.test" } }));
    expect(await resolveListing({ ref: "k7m2x9qa" }, { cache, warn })).toBeNull();

    // A slug that would put something unexpected into a Location header.
    fetchMock.mockResolvedValueOnce(json(200, { ...LIVE, slug: "//evil.example" }));
    expect(await resolveListing({ ref: "k7m2x9qa" }, { cache, warn })).toBeNull();

    expect(cache.size).toBe(0);
    for (const [message] of warn.mock.calls) expect(message).not.toContain("edge-key");
  });

  it("shares one request between concurrent lookups", async () => {
    let release: (r: Response) => void = () => {};
    fetchMock.mockReturnValue(new Promise<Response>((resolve) => (release = resolve)));
    const cache = new ResolveCache();
    const a = resolveListing({ ref: "k7m2x9qa" }, { cache, warn });
    const b = resolveListing({ ref: "k7m2x9qa" }, { cache, warn });
    release(json(200, LIVE));
    expect(await a).toEqual(LIVE);
    expect(await b).toEqual(LIVE);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("resolveListing fresh (W1-FE1-2)", () => {
  it("skips the cached answer and caches the fresh one", async () => {
    const cache = new ResolveCache();
    const renamed = { ...LIVE, slug: "4-bhk-independent-house-for-sale-in-koramangala-bengaluru" };
    fetchMock.mockResolvedValueOnce(json(200, LIVE)).mockResolvedValueOnce(json(200, renamed));
    expect(await resolveListing({ ref: "k7m2x9qa" }, { cache, warn })).toMatchObject({ slug: LIVE.slug });
    expect(await resolveListing({ ref: "k7m2x9qa" }, { cache, warn })).toMatchObject({ slug: LIVE.slug });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await resolveListing({ ref: "k7m2x9qa" }, { cache, warn, fresh: true })).toMatchObject({
      slug: renamed.slug,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(await resolveListing({ ref: "k7m2x9qa" }, { cache, warn })).toMatchObject({ slug: renamed.slug });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
