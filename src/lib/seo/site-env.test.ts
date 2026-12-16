import { describe, expect, it } from "vitest";

import { assertSiteUrlForBuild, isBuildPhase, isProductionEnv } from "./site-env";

describe("isProductionEnv", () => {
  it("is true only for NIVAS_ENV=production", () => {
    expect(isProductionEnv({ NIVAS_ENV: " Production " })).toBe(true);
    expect(isProductionEnv({ NIVAS_ENV: "prod" })).toBe(false);
    expect(isProductionEnv({})).toBe(false);
  });
});

describe("assertSiteUrlForBuild", () => {
  it("fails a production build without the site URL, with a clear message", () => {
    expect(() => assertSiteUrlForBuild({}, true)).toThrow(/NEXT_PUBLIC_SITE_URL is not set/);
    expect(() => assertSiteUrlForBuild({ NEXT_PUBLIC_SITE_URL: "  " }, true)).toThrow(/https:\/\/nivas\.example/);
  });

  it("rejects values that can't be an origin", () => {
    expect(() => assertSiteUrlForBuild({ NEXT_PUBLIC_SITE_URL: "nivas.in" }, true)).toThrow(/absolute URL/);
    expect(() => assertSiteUrlForBuild({ NEXT_PUBLIC_SITE_URL: "ftp://nivas.in" }, true)).toThrow(/https/);
    expect(() => assertSiteUrlForBuild({ NEXT_PUBLIC_SITE_URL: "https://nivas.in/en" }, true)).toThrow(/origin/);
    expect(() =>
      assertSiteUrlForBuild({ NEXT_PUBLIC_SITE_URL: "http://nivas.in", NIVAS_ENV: "production" }, true),
    ).toThrow(/https when NIVAS_ENV=production/);
  });

  it("accepts an origin, and never checks dev or start", () => {
    expect(() => assertSiteUrlForBuild({ NEXT_PUBLIC_SITE_URL: "https://nivas.example/" }, true)).not.toThrow();
    expect(() => assertSiteUrlForBuild({ NEXT_PUBLIC_SITE_URL: "http://localhost:3000" }, true)).not.toThrow();
    expect(() => assertSiteUrlForBuild({}, false)).not.toThrow();
  });
});

describe("isBuildPhase", () => {
  it("is true only in the production build phase", () => {
    expect(isBuildPhase({ NEXT_PHASE: "phase-production-build" })).toBe(true);
    expect(isBuildPhase({ NEXT_PHASE: "phase-production-server" })).toBe(false);
    expect(isBuildPhase({})).toBe(false);
  });
});
