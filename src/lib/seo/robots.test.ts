import { afterEach, describe, expect, it, vi } from "vitest";

import { DISALLOWED_PATHS, robotsFor } from "./robots";

afterEach(() => vi.unstubAllEnvs());

describe("robotsFor", () => {
  it("disallows everything outside production", () => {
    for (const env of [{}, { NIVAS_ENV: "local" }, { NIVAS_ENV: "staging" }, { NIVAS_ENV: "ci" }]) {
      expect(robotsFor(env)).toEqual({ rules: { userAgent: "*", disallow: "/" } });
    }
  });

  it("matches §3.9 in production, with an absolute sitemap", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://www.nivas.in");
    const robots = robotsFor({ NIVAS_ENV: "production" });
    expect(robots.sitemap).toBe("https://www.nivas.in/sitemap.xml");
    expect(robots.rules).toEqual({ userAgent: "*", allow: "/", disallow: [...DISALLOWED_PATHS] });
    for (const path of ["/r/", "/alerts/", "/account", "/enquiries", "/admin", "/compare", "/search", "/api/"]) {
      expect(DISALLOWED_PATHS).toContain(path);
    }
  });
});
