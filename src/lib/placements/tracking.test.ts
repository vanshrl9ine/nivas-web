import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sendEvents = vi.fn();
vi.mock("@/lib/api/endpoints", () => ({
  promotionApi: { sendEvents: (body: unknown) => sendEvents(body) },
}));

// qa2's shared PII scanner, the one the e2e suite runs over every page.
import { findPersonalData } from "../../../e2e/pii.mjs";

import { takePromotionToken } from "./attribution";
import { promotedItem } from "./fixtures.test-helpers";
import {
  BEACON_FLUSH_MS,
  currentPageView,
  flush,
  promotedGaParams,
  recordClick,
  recordImpression,
  resetPromotionTracking,
} from "./tracking";

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function fakeBrowser(path = "/search", search = "?city=bengaluru&listingType=RENT") {
  const store = new Map<string, string>();
  const gtag = vi.fn();
  const location = { pathname: path, search, origin: "https://nivas.test" };
  vi.stubGlobal("window", {
    gtag,
    location,
    addEventListener: vi.fn(),
    sessionStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    },
  });
  vi.stubGlobal("document", { addEventListener: vi.fn(), visibilityState: "visible" });
  return { gtag, location };
}

function gaEvents(gtag: ReturnType<typeof vi.fn>, name: string) {
  return gtag.mock.calls.filter((call) => call[0] === "event" && call[1] === name).map((c) => c[2]);
}

describe("promotedGaParams (PL-8)", () => {
  it("names the surface, slot, place and listing, and nothing else", () => {
    expect(promotedGaParams(promotedItem(), 1)).toEqual({
      promotion_id: "SEARCH_TOP",
      promotion_name: "Top of search",
      creative_slot: "search_top_1",
      location_id: "bengaluru",
      items: [
        {
          item_id: "19574e64-c30e-413e-8464-0b9e785fc5af",
          item_category: "apartment",
          location_id: "bengaluru",
          price: 42000,
          index: 0,
        },
      ],
    });
  });

  it("uses the locality slug on LOCALITY_TOP", () => {
    const params = promotedGaParams(
      promotedItem({ surface: "LOCALITY_TOP", creativeSlot: "locality_top_1" }),
      2,
    );
    expect(params.location_id).toBe("bengaluru-koramangala");
    expect(params.items[0].index).toBe(1);
  });

  it("never sends the seller's title, even one with a phone number in it (W1-FE2-1)", () => {
    const item = promotedItem();
    item.listing.title = "Call 98765 43210 for this flat";
    const params = promotedGaParams(item, 1);
    expect(params.items[0]).not.toHaveProperty("item_name");
    expect(JSON.stringify(params)).not.toMatch(/Call|98765|43210/);
    expect(findPersonalData(JSON.stringify(params))).toEqual([]);
  });

  it("never carries the token or seller data", () => {
    const text = JSON.stringify(promotedGaParams(promotedItem(), 1));
    expect(text).not.toContain("v1.");
    expect(text).not.toMatch(/phone|email|owner/i);
  });
});

describe("recording promoted slots", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sendEvents.mockReset();
    sendEvents.mockResolvedValue(undefined);
    resetPromotionTracking();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("counts an impression once per slot per page view, in GA and the beacon", () => {
    const { gtag } = fakeBrowser();
    const item = promotedItem();
    expect(recordImpression(item, 1)).toBe(true);
    expect(recordImpression(item, 1)).toBe(false);
    expect(gaEvents(gtag, "view_promotion")).toHaveLength(1);

    expect(sendEvents).not.toHaveBeenCalled();
    vi.advanceTimersByTime(BEACON_FLUSH_MS);
    expect(sendEvents).toHaveBeenCalledTimes(1);
    const body = sendEvents.mock.calls[0][0];
    expect(body).toEqual({
      pageViewId: expect.stringMatching(UUID_V4),
      events: [{ token: item.impressionToken, type: "IMPRESSION" }],
    });
  });

  it("starts a new page view, with a new id, when the URL changes", () => {
    const { location } = fakeBrowser();
    const item = promotedItem();
    const first = currentPageView().id;
    recordImpression(item, 1);
    location.search = "?city=bengaluru&listingType=RENT&bedrooms=2";
    expect(recordImpression(item, 1)).toBe(true);
    flush();
    const ids = sendEvents.mock.calls.map((call) => call[0].pageViewId);
    expect(new Set(ids).size).toBe(2);
    expect(ids).toContain(first);
  });

  it("sends a click at once and keeps the token for an enquiry within 30 minutes", () => {
    const { gtag } = fakeBrowser();
    const item = promotedItem();
    recordClick(item, 1);
    expect(gaEvents(gtag, "select_promotion")).toEqual([promotedGaParams(item, 1)]);
    expect(sendEvents).toHaveBeenCalledWith({
      pageViewId: expect.stringMatching(UUID_V4),
      events: [{ token: item.impressionToken, type: "CLICK" }],
    });
    expect(takePromotionToken(item.listing.id)).toBe(item.impressionToken);
    expect(takePromotionToken(item.listing.id, Date.now() + 31 * 60 * 1000)).toBeUndefined();
    expect(takePromotionToken("another-listing")).toBeUndefined();
  });

  it("sends at most 10 events per request", () => {
    fakeBrowser();
    for (let i = 0; i < 12; i++) {
      recordImpression(
        promotedItem({ placementId: `pl-${i}`, impressionToken: `v1.t.${i}` }),
        i + 1,
      );
    }
    vi.advanceTimersByTime(BEACON_FLUSH_MS);
    const sizes = sendEvents.mock.calls.map((call) => call[0].events.length);
    expect(sizes).toEqual([10, 2]);
  });

  it("swallows a failed beacon (fail open, never retried)", async () => {
    fakeBrowser();
    sendEvents.mockRejectedValue(new Error("down"));
    recordClick(promotedItem(), 1);
    await Promise.resolve();
    expect(sendEvents).toHaveBeenCalledTimes(1);
  });

  it("sends no personal data to GA", () => {
    const { gtag } = fakeBrowser();
    recordImpression(promotedItem(), 1);
    recordClick(promotedItem(), 1);
    const sent = JSON.stringify(gtag.mock.calls);
    expect(sent).not.toMatch(/@|\+91|\d{10}/);
  });
});
