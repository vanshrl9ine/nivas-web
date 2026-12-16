import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  billingApi,
  contactApi,
  leadApi,
  promotionApi,
  savedSearchApi,
  searchApi,
} from "@/lib/api/endpoints";

/** The URLs, methods and headers the new contract endpoints send (backlog §3). */
describe("contract endpoints", () => {
  let calls: { url: string; init: RequestInit }[];

  beforeEach(() => {
    const store = new Map([["nivas.accessToken", "token"]]);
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
        calls.push({ url, init });
        return new Response("{}", { status: 200 });
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const path = () => calls[0].url.replace("http://localhost:8080", "");
  const auth = () => new Headers(calls[0].init.headers).get("Authorization");

  it("asks for promoted cards with the surfaces comma-separated and no token", async () => {
    await searchApi.promoted({
      surfaces: ["LOCALITY_TOP", "SEARCH_TOP"],
      city: "bengaluru",
      listingType: "RENT",
      localitySlugs: ["bengaluru-koramangala"],
      bedrooms: [2],
    });
    expect(path()).toBe(
      "/api/v1/search/promoted?surfaces=LOCALITY_TOP%2CSEARCH_TOP&city=bengaluru&listingType=RENT&localitySlugs=bengaluru-koramangala&bedrooms=2",
    );
    expect(auth()).toBeNull();
  });

  it("posts promotion events with keepalive, signed when possible", async () => {
    await promotionApi.sendEvents({
      pageViewId: "8f9c2f4e-6a43-4b9e-9a51-6f3f1d7b2c10",
      events: [{ token: "v1.a.b", type: "IMPRESSION" }],
    });
    expect(path()).toBe("/api/v1/analytics/promotion-events");
    expect(calls[0].init.keepalive).toBe(true);
    expect(auth()).toBe("Bearer token");
  });

  it("reveals a contact with the promotion token in the body", async () => {
    await contactApi.reveal("p1", { promotionToken: "v1.x.y" });
    expect(path()).toBe("/api/v1/properties/p1/contact-reveal");
    expect(calls[0].init.method).toBe("POST");
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ promotionToken: "v1.x.y" });
  });

  it("asks for lead counts as one comma-separated parameter", async () => {
    await leadApi.counts(["a", "b"]);
    expect(path()).toBe("/api/v1/leads/counts?propertyIds=a%2Cb");
  });

  it("signs the packages call only when it names a listing", async () => {
    await billingApi.packages("bengaluru");
    expect(auth()).toBeNull();
    calls = [];
    await billingApi.packages(undefined, "p1");
    expect(path()).toBe("/api/v1/packages?listingId=p1");
    expect(auth()).toBe("Bearer token");
  });

  it("previews an unsubscribe without signing in", async () => {
    await savedSearchApi.unsubscribePreview("v1.t.s");
    expect(path()).toBe("/api/v1/saved-searches/unsubscribe/preview?t=v1.t.s");
    expect(auth()).toBeNull();
  });
});
