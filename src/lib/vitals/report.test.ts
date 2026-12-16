import { afterEach, describe, expect, it, vi } from "vitest";

import { ANALYTICS_CONSENT_KEY } from "@/lib/analytics";

import { sendVitals, vitalsEvent, type VitalsMetric } from "./report";

const lcp: VitalsMetric = {
  name: "LCP",
  value: 2412.7,
  rating: "good",
  id: "v5-1765900000000-8123456789012",
  navigationType: "navigate",
};

function fakeWindow(consent: string | null, pathname = "/") {
  const gtag = vi.fn();
  vi.stubGlobal("window", {
    gtag,
    location: { origin: "https://nivas.test", pathname },
    localStorage: { getItem: (key: string) => (key === ANALYTICS_CONSENT_KEY ? consent : null) },
  });
  return gtag;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("vitalsEvent", () => {
  it("sends the metric with the page's template, never its path or query", () => {
    const event = vitalsEvent(lcp, "/city/bengaluru?q=near+my+office&utm_source=x");
    expect(event).toEqual({
      metric_name: "LCP",
      value: 2413,
      rating: "good",
      page_type: "city",
      metric_id: lcp.id,
      navigation_type: "navigate",
    });
    expect(JSON.stringify(event)).not.toMatch(/bengaluru|office|utm|\?/);
  });

  it("types home, listing and search pages", () => {
    expect(vitalsEvent(lcp, "/")?.page_type).toBe("home");
    expect(
      vitalsEvent(lcp, "/properties/2-bhk-apartment-for-rent-in-koramangala-bengaluru-b1r2k0a1")
        ?.page_type,
    ).toBe("listing");
    expect(vitalsEvent(lcp, "/search")?.page_type).toBe("search");
  });

  it("keeps CLS as a fraction and rounds times to whole milliseconds", () => {
    expect(vitalsEvent({ ...lcp, name: "CLS", value: 0.123456 }, "/")?.value).toBe(0.1235);
    expect(vitalsEvent({ ...lcp, name: "TTFB", value: 80.4 }, "/")?.value).toBe(80);
    expect(vitalsEvent({ ...lcp, name: "INP", value: 199.5, rating: "good" }, "/")).toMatchObject({
      metric_name: "INP",
      value: 200,
    });
  });

  it("leaves out Next.js's own metrics and anything unrated or not a number", () => {
    expect(vitalsEvent({ ...lcp, name: "Next.js-hydration" }, "/")).toBeNull();
    expect(vitalsEvent({ ...lcp, name: "FID" }, "/")).toBeNull();
    expect(vitalsEvent({ ...lcp, rating: undefined }, "/")).toBeNull();
    expect(vitalsEvent({ ...lcp, value: Number.NaN }, "/")).toBeNull();
  });

  it("omits navigation_type when the browser gives none", () => {
    expect(vitalsEvent({ ...lcp, navigationType: undefined }, "/")).not.toHaveProperty(
      "navigation_type",
    );
  });
});

describe("sendVitals", () => {
  it("sends web_vitals once the visitor has allowed analytics", () => {
    const gtag = fakeWindow("granted", "/city/bengaluru");
    expect(sendVitals(lcp, "/city/bengaluru")).toBe(true);
    expect(gtag).toHaveBeenCalledWith(
      "event",
      "web_vitals",
      expect.objectContaining({ metric_name: "LCP", page_type: "city", metric_id: lcp.id }),
    );
  });

  it("sends nothing when consent is denied or not given yet", () => {
    for (const consent of ["denied", null]) {
      const gtag = fakeWindow(consent);
      expect(sendVitals(lcp, "/")).toBe(false);
      expect(gtag).not.toHaveBeenCalled();
    }
  });

  it("sends nothing from the admin console, consent or not", () => {
    const gtag = fakeWindow("granted", "/admin/listings");
    sendVitals(lcp, "/admin/listings");
    expect(gtag).not.toHaveBeenCalled();
  });

  it("sends nothing on the server", () => {
    expect(sendVitals(lcp, "/")).toBe(false);
  });
});
