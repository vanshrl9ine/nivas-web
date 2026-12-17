import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ApiError,
  apiFetch,
  formatFieldErrors,
  formatRetryAfter,
  setSessionExpiredHandler,
  viewerId,
} from "@/lib/api/client";

describe("formatRetryAfter", () => {
  it("keeps short waits in seconds", () => {
    expect(formatRetryAfter(1)).toBe("1 second");
    expect(formatRetryAfter(45)).toBe("45 seconds");
  });

  it("rounds longer waits up to minutes, then hours", () => {
    expect(formatRetryAfter(60)).toBe("1 minute");
    expect(formatRetryAfter(1371)).toBe("23 minutes");
    expect(formatRetryAfter(3600)).toBe("1 hour");
    expect(formatRetryAfter(5400)).toBe("2 hours");
  });

  it("is what a rate-limited error says", () => {
    const error = new ApiError({ status: 429, detail: "Too many" }, 1371);
    expect(error.userMessage).toBe("Too many requests. Try again in 23 minutes.");
  });
});

describe("formatFieldErrors", () => {
  it("names each field once, readably", () => {
    expect(
      formatFieldErrors([
        { field: "title", message: "size must be between 10 and 180" },
        { field: "title", message: "must not be blank" },
        { field: "price", message: "must be greater than or equal to 1.0" },
      ]),
    ).toBe("Title: size must be between 10 and 180; Price: must be greater than or equal to 1.0");
  });

  it("splits camelCase and drops list indexes", () => {
    expect(
      formatFieldErrors([
        { field: "carpetAreaSqft", message: "must be positive" },
        { field: "images[0].url", message: "must be a URL" },
      ]),
    ).toBe("Carpet area sqft: must be positive; Images url: must be a URL");
  });
});

/**
 * A dead session: the stored access token is refused and so is the refresh
 * token. Exercised against a stubbed fetch and localStorage.
 */
describe("apiFetch with a dead session", () => {
  let store: Map<string, string>;
  let expired: number;
  let calls: { url: string; auth: string | null }[];

  beforeEach(() => {
    store = new Map([
      ["nivas.accessToken", "stale"],
      ["nivas.refreshToken", "revoked"],
    ]);
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => store.set(key, value),
        removeItem: (key: string) => store.delete(key),
      },
    });
    calls = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        const auth = new Headers(init.headers).get("Authorization");
        calls.push({ url, auth });
        if (url.endsWith("/auth/refresh")) {
          return new Response(JSON.stringify({ status: 401 }), { status: 401 });
        }
        if (auth) return new Response(JSON.stringify({ status: 401 }), { status: 401 });
        return new Response(JSON.stringify({ id: "listing" }), { status: 200 });
      }),
    );
    expired = 0;
    setSessionExpiredHandler(() => {
      expired += 1;
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("replays a public request without the token", async () => {
    await expect(apiFetch("/api/v1/properties/1", { optionalAuth: true })).resolves.toEqual({
      id: "listing",
    });
    expect(calls.at(-1)).toEqual({ url: "http://localhost:8080/api/v1/properties/1", auth: null });
    expect(store.has("nivas.accessToken")).toBe(false);
  });

  it("reports the expiry once for requests that share one refresh", async () => {
    await Promise.allSettled([
      apiFetch("/api/v1/auth/me"),
      apiFetch("/api/v1/properties/1", { optionalAuth: true }),
      apiFetch("/api/v1/shortlist"),
    ]);
    expect(expired).toBe(1);
    expect(calls.filter((call) => call.url.endsWith("/auth/refresh"))).toHaveLength(1);
  });

  it("fails a signed-in-only request with a recognisable error", async () => {
    const failure = await apiFetch("/api/v1/shortlist").catch((caught: unknown) => caught);
    expect(failure).toBeInstanceOf(ApiError);
    expect((failure as ApiError).isSessionExpired).toBe(true);
  });
});

describe("viewerId", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("creates one random id per browser and keeps it", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => store.set(key, value),
      },
    });
    const first = viewerId();
    expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(viewerId()).toBe(first);
  });

  it("replaces a tampered value", () => {
    const store = new Map([["nivas.viewerId", "not-a-uuid"]]);
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => store.set(key, value),
      },
    });
    expect(viewerId()).not.toBe("not-a-uuid");
  });
});

describe("apiFetch bodies", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function respond(response: Response) {
    vi.stubGlobal("window", {
      localStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined },
    });
    vi.stubGlobal("fetch", vi.fn(async () => response));
  }

  it("reads an empty 202 as no body instead of failing", async () => {
    respond(new Response(null, { status: 202 }));
    await expect(apiFetch("/api/v1/auth/password/forgot", { method: "POST" })).resolves.toBe(
      undefined,
    );
  });

  it("carries publish warnings and field error codes on the error", async () => {
    respond(
      new Response(
        JSON.stringify({
          status: 422,
          code: "publish_warning",
          warnings: [{ code: "PRICE_OUTLIER", median: 52000 }],
          errors: [{ field: "city", code: "unknown_city", message: "Unknown city" }],
        }),
        { status: 422 },
      ),
    );
    const failure = (await apiFetch("/api/v1/properties", { method: "POST" }).catch(
      (caught: unknown) => caught,
    )) as ApiError;
    expect(failure.code).toBe("publish_warning");
    expect(failure.warnings).toEqual([{ code: "PRICE_OUTLIER", median: 52000 }]);
    expect(failure.fieldErrors[0].code).toBe("unknown_city");
  });
});
