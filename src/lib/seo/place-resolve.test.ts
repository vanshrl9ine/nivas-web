import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  citySlugsFrom,
  hubPathOf,
  placeFrom,
  PLACE_TTL_MS,
  resolveCitySlugs,
  resolvePlace,
  type CitiesOutcome,
  type PlaceOutcome,
} from "./place-resolve";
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

const found = (citySlug: string, localityUrlSlug: string | null = null) => ({ state: "FOUND" as const, citySlug, localityUrlSlug });

describe("placeFrom (W2-QA2-FE1-5, PM-ADMIN-SEO-03)", () => {
  it("gives the current slugs for an alias, a renamed locality or a current place", () => {
    expect(placeFrom({ state: "MOVED", city: { slug: "gurugram" }, locality: null }, { citySlug: "gurgaon" })).toEqual(found("gurugram"));
    expect(
      placeFrom(
        { state: "MOVED", city: { slug: "bengaluru" }, locality: { urlSlug: "koramangala" } },
        { citySlug: "bengaluru", localityUrlSlug: "koramangala-6th-block" },
      ),
    ).toEqual(found("bengaluru", "koramangala"));
    expect(
      placeFrom({ state: "MOVED", city: { slug: "mumbai" }, locality: null }, { citySlug: "bombay", localityUrlSlug: "bandra-west" }),
    ).toEqual(found("mumbai", "bandra-west"));
    expect(
      placeFrom({ state: "OK", city: { slug: "pune", name: "Pune" }, locality: { urlSlug: "baner", slug: "baner" } }, { citySlug: "pune", localityUrlSlug: "baner" }),
    ).toEqual(found("pune", "baner"));
  });

  it("answers NOT_FOUND for a city without the asked locality", () => {
    expect(placeFrom({ state: "OK", city: { slug: "pune" }, locality: null }, { citySlug: "pune", localityUrlSlug: "nowhere" })).toEqual({
      state: "NOT_FOUND",
    });
  });

  it("refuses anything that is not a safe slug for a Location header", () => {
    expect(placeFrom({ state: "MOVED", city: { slug: "//evil.example" }, locality: null }, { citySlug: "x" })).toBeNull();
    expect(placeFrom({ state: "MOVED", city: { slug: "pune" }, locality: { urlSlug: "../admin" } }, { citySlug: "pune", localityUrlSlug: "a" })).toBeNull();
    expect(placeFrom({ state: "WHAT", city: { slug: "pune" } }, { citySlug: "pune" })).toBeNull();
    expect(placeFrom(null, { citySlug: "pune" })).toBeNull();
  });

  it("builds the hub path from the slugs", () => {
    expect(hubPathOf(found("gurugram"))).toBe("/city/gurugram");
    expect(hubPathOf(found("bengaluru", "koramangala"))).toBe("/city/bengaluru/koramangala");
  });
});

describe("resolvePlace", () => {
  it("asks the places API with the edge key and caches the answer for five minutes", async () => {
    let now = 0;
    const cache = newCache(() => now);
    fetchMock.mockResolvedValue(json(200, { state: "MOVED", city: { slug: "gurugram" }, locality: null }));
    expect(await resolvePlace({ citySlug: "gurgaon" }, { cache, warn })).toEqual(found("gurugram"));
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

describe("resolveCitySlugs (PM-ADMIN-SEO-03)", () => {
  const cities = [
    { slug: "bengaluru", name: "Bengaluru" },
    { slug: "mumbai", name: "Mumbai" },
  ];

  it("reads the active city slugs with the edge key and caches them for five minutes", async () => {
    let now = 0;
    const cache = new ResolveCache<CitiesOutcome>({ ttl: () => PLACE_TTL_MS, now: () => now });
    fetchMock.mockResolvedValue(json(200, cities));
    expect(await resolveCitySlugs({ cache, warn })).toEqual(["bengaluru", "mumbai"]);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("http://api.test/api/v1/places/cities");
    expect((init?.headers as Record<string, string>)["X-Nivas-Edge-Key"]).toBe("edge-key");
    await resolveCitySlugs({ cache, warn });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    now = PLACE_TTL_MS + 1;
    await resolveCitySlugs({ cache, warn });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("returns null on a timeout, a 5xx or a body that isn't a list of slugs, and caches none of them", async () => {
    const cache = new ResolveCache<CitiesOutcome>({ ttl: () => PLACE_TTL_MS });
    fetchMock.mockRejectedValueOnce(new DOMException("timed out", "TimeoutError"));
    expect(await resolveCitySlugs({ cache, warn })).toBeNull();
    fetchMock.mockResolvedValueOnce(json(503, {}));
    expect(await resolveCitySlugs({ cache, warn })).toBeNull();
    fetchMock.mockResolvedValueOnce(json(200, [{ slug: "../admin" }]));
    expect(await resolveCitySlugs({ cache, warn })).toBeNull();
    expect(cache.size).toBe(0);
    for (const [message] of warn.mock.calls) expect(message).not.toContain("edge-key");
  });

  it("accepts only a non-empty list of slugs", () => {
    expect(citySlugsFrom(cities)).toEqual(["bengaluru", "mumbai"]);
    expect(citySlugsFrom([])).toBeNull();
    expect(citySlugsFrom({ content: cities })).toBeNull();
    expect(citySlugsFrom([{ slug: "pune" }, null])).toBeNull();
  });
});
