import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ATTRIBUTION_WINDOW_MS,
  recordPromotedClick,
  takePromotionToken,
} from "@/lib/placements/attribution";

describe("promoted click attribution", () => {
  let store: Map<string, string>;
  const start = Date.parse("2026-12-16T10:00:00Z");

  beforeEach(() => {
    store = new Map();
    vi.stubGlobal("window", {
      sessionStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => void store.set(key, value),
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns the clicked card's token for that listing within 30 minutes", () => {
    recordPromotedClick("p1", "v1.token.sig", start);
    expect(takePromotionToken("p1", start + ATTRIBUTION_WINDOW_MS - 1)).toBe("v1.token.sig");
  });

  it("keeps it for both an enquiry and a reveal", () => {
    recordPromotedClick("p1", "v1.token.sig", start);
    expect(takePromotionToken("p1", start + 1000)).toBe("v1.token.sig");
    expect(takePromotionToken("p1", start + 2000)).toBe("v1.token.sig");
  });

  it("forgets it after 30 minutes", () => {
    recordPromotedClick("p1", "v1.token.sig", start);
    expect(takePromotionToken("p1", start + ATTRIBUTION_WINDOW_MS)).toBeUndefined();
  });

  it("never attributes another listing", () => {
    recordPromotedClick("p1", "v1.token.sig", start);
    expect(takePromotionToken("p2", start + 1000)).toBeUndefined();
  });

  it("keeps the latest click per listing, and others alongside", () => {
    recordPromotedClick("p1", "first", start);
    recordPromotedClick("p2", "other", start + 1000);
    recordPromotedClick("p1", "second", start + 2000);
    expect(takePromotionToken("p1", start + 3000)).toBe("second");
    expect(takePromotionToken("p2", start + 3000)).toBe("other");
  });

  it("ignores tampered storage", () => {
    store.set("nivas.promotion-clicks", "{not json");
    expect(takePromotionToken("p1", start)).toBeUndefined();
    store.set("nivas.promotion-clicks", JSON.stringify([{ listingId: "p1", token: 5, at: start }]));
    expect(takePromotionToken("p1", start)).toBeUndefined();
  });

  it("does nothing on the server", () => {
    vi.unstubAllGlobals();
    expect(() => recordPromotedClick("p1", "t")).not.toThrow();
    expect(takePromotionToken("p1")).toBeUndefined();
  });
});
