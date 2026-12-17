import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  adminApi,
  authApi,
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

  it("keeps a hostile id inside its own path segment (W1-FE2-2)", async () => {
    await adminApi.acknowledge("../users/x/deactivate?");
    const sent = new URL(calls[0].url);
    expect(sent.pathname).toBe("/api/v1/admin/listings/..%2Fusers%2Fx%2Fdeactivate%3F/acknowledge");
    expect(sent.pathname.startsWith("/api/v1/admin/listings/")).toBe(true);
    expect(sent.search).toBe("");
  });

  it("never lets an id collapse to a parent path", async () => {
    for (const id of ["", ".", "..", "%2e%2E", ".%2e"]) {
      calls = [];
      await adminApi.restore(id);
      expect(new URL(calls[0].url).pathname, JSON.stringify(id)).toBe(
        "/api/v1/admin/listings/-/restore",
      );
    }
  });
  it("asks for a sign-in code on WhatsApp only when chosen (BE3-20)", async () => {
    await authApi.requestOtp("9876543210", "WHATSAPP");
    expect(path()).toBe("/api/v1/auth/otp/request");
    expect(JSON.parse(String(calls[0].init.body))).toEqual({
      phone: "9876543210",
      channel: "WHATSAPP",
    });
    calls = [];
    await authApi.requestOtp("9876543210");
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ phone: "9876543210" });
  });

  it("cancels a placement only with a reason (be2 wave 3)", async () => {
    await adminApi.cancelPlacement("p-1", "  Seller asked for a refund  ");
    expect(path()).toBe("/api/v1/admin/placements/p-1/cancel");
    expect(calls[0].init.method).toBe("POST");
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ reason: "Seller asked for a refund" });
    calls = [];
    await expect(adminApi.cancelPlacement("p-1", "   ")).rejects.toThrow(/reason/);
    await expect(adminApi.cancelPlacement("p-1", "x".repeat(501))).rejects.toThrow(/reason/);
    expect(calls).toEqual([]);
  });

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
