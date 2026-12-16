import { afterEach, describe, expect, it, vi } from "vitest";

import { ANALYTICS_CONSENT_KEY } from "@/lib/analytics";

import { analyticsAttribution, gaClientIdFromCookie } from "./client-id";

describe("gaClientIdFromCookie", () => {
  it("reads the last two numbers of GA's cookie", () => {
    expect(gaClientIdFromCookie("theme=dark; _ga=GA1.1.1234567890.1765000000; _ga_X=GS1.1.x")).toBe(
      "1234567890.1765000000",
    );
    expect(gaClientIdFromCookie("_ga=GA1.2.42.1765000000")).toBe("42.1765000000");
  });

  it("is null without the cookie or with another shape", () => {
    expect(gaClientIdFromCookie("")).toBeNull();
    expect(gaClientIdFromCookie("_ga_ABC=GS1.1.1.1")).toBeNull();
    expect(gaClientIdFromCookie("_ga=someone@example.com")).toBeNull();
  });
});

describe("analyticsAttribution (DEC-89)", () => {
  afterEach(() => vi.unstubAllGlobals());

  function browser(consent: string | null, cookie: string) {
    vi.stubGlobal("window", {
      localStorage: { getItem: (key: string) => (key === ANALYTICS_CONSENT_KEY ? consent : null) },
    });
    vi.stubGlobal("document", { cookie });
  }

  it("sends the client id only with analytics consent", () => {
    browser("granted", "_ga=GA1.1.1234567890.1765000000");
    expect(analyticsAttribution()).toEqual({ analytics: { gaClientId: "1234567890.1765000000" } });
    browser("denied", "_ga=GA1.1.1234567890.1765000000");
    expect(analyticsAttribution()).toEqual({});
    browser(null, "_ga=GA1.1.1234567890.1765000000");
    expect(analyticsAttribution()).toEqual({});
  });

  it("sends nothing when consent is given but GA has set no cookie", () => {
    browser("granted", "");
    expect(analyticsAttribution()).toEqual({});
  });
});
