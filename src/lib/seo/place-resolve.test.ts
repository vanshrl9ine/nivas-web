import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { hubPathFrom, PLACE_TTL_MS, resolvePlace, type PlaceOutcome } from "./place-resolve";
import { ResolveCache } from "./resolve-cache";

const fetchMock = vi.fn<typeof fetch>();
const warn = vi.fn<(message: string) => void>();

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const newCache = (now?: () => number) => new ResolveCache<PlaceOutcome>({ ttl: () => PLACE_TTL_MS, now });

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

describe("hubPathFrom (W2-QA2-FE1-5)", () => {
  it("gives the current hub path for an alias, a renamed locality or a current place", () => {
    expect(hubPathFrom({ state: "MOVED", city: { slug: "gurugram" }, locality: null }, { citySlug: "gurgaon" })).toBe("/city/gurugram");
    expect(
      hubPathFrom(
        { state: "MOVED", city: { slug: "bengaluru" }, locality: { urlSlug: "koramangala" } },
        { citySlug: "bengaluru", localityUrlSlug: "koramangala-6th-block" },
      ),
    ).toBe("/city/bengaluru/koramangala");
    expect(
      hubPathFrom({ state: "MOVED", city: { slug: "mumbai" }, locality: null }, { citySlug: "bombay", localityUrlSlug: "bandra-west" }),
    ).toBe("/city/mumbai/bandra-west");
    expect(
      hubPathFrom({ state: "OK", city: { slug: "pune", name: "Pune" }, locality: { urlSlug: "baner", slug: "baner" } }, { citySlug: "pune", localityUrlSlug: "baner" }),
    ).toBe("/city/pune/baner");
  });

  it("refuses anything that is not a safe slug for a Location header", () => {
    expect(hubPathFrom({ state: "MOVED", city: { slug: "//evil.example" }, locality: null }, { citySlug: "x" })).toBeNull();
    expect(hubPathFrom({ state: "MOVED", city: { slug: "pune" }, locality: { urlSlug: "../admin" } }, { citySlug: "pune", localityUrlSlug: "a" })).toBeNull();
    expect(hubPathFrom({ state: "WHAT", city: { slug: "pune" } }, { citySlug: "pune" })).toBeNull();
    expect(hubPathFrom(null, { citySlug: "pune" })).toBeNull();
  });
});

describe("resolvePlace", () => {
  it("asks the places API with the edge key and caches the answer for five minutes", async () => {
    let now = 0;
    const cache = newCache(() => now);
    fetchMock.mockResolvedValue(json(200, { state: "MOVED", city: { slug: "gurugram" }, locality: null }));
    expect(await resolvePlace({ citySlug: "gurgaon" }, { cache, warn })).toEqual({ state: "FOUND", path: "/city/gurugram" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("http://api.test/api/v1/places/resolve?city=gurgaon");
    expect((init?.headers as Record<string, string>)["X-Nivas-Edge-Key"]).toBe("edge-key");
    await resolvePlace({ citySlug: "gurgaon" }, { cache, warn });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    now = PLACE_TTL_MS + 1;
    await resolvePlace({ citySlug: "gurgaon" }, { cache, warn });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("answers NOT_FOUND for unknown places and non-slugs without a failure", async () => {
    const cache = newCache();
    fetchMock.mockResolvedValueOnce(json(404, { code: "not_found" }));
    expect(await resolvePlace({ citySlug: "zz-nowhere" }, { cache, warn })).toEqual({ state: "NOT_FOUND" });
    fetchMock.mockResolvedValueOnce(json(200, { state: "OK", city: { slug: "pune" }, locality: null }));
    expect(await resolvePlace({ citySlug: "pune", localityUrlSlug: "nowhere" }, { cache, warn })).toEqual({ state: "NOT_FOUND" });
    expect(await resolvePlace({ citySlug: "Pune%2F" }, { cache, warn })).toEqual({ state: "NOT_FOUND" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(warn).not.toHaveBeenCalled();
  });

  it("returns null on a timeout, a 5xx, a redirect or an unsafe body, and caches none of them", async () => {
    const cache = newCache();
    fetchMock.mockRejectedValueOnce(new DOMException("timed out", "TimeoutError"));
    expect(await resolvePlace({ citySlug: "pune" }, { cache, warn })).toBeNull();
    fetchMock.mockResolvedValueOnce(json(503, {}));
    expect(await resolvePlace({ citySlug: "pune" }, { cache, warn })).toBeNull();
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 302, headers: { Location: "https://x.test" } }));
    expect(await resolvePlace({ citySlug: "pune" }, { cache, warn })).toBeNull();
    fetchMock.mockResolvedValueOnce(json(200, { state: "MOVED", city: { slug: "//evil.example" }, locality: null }));
    expect(await resolvePlace({ citySlug: "pune" }, { cache, warn })).toBeNull();
    expect(cache.size).toBe(0);
    for (const [message] of warn.mock.calls) expect(message).not.toContain("edge-key");
  });
});
