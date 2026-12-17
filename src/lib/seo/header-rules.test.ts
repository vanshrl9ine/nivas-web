import { describe, expect, it } from "vitest";

import { REDIRECT_HEADERS } from "@/lib/server/promotion-click";

import { CLICK_REDIRECT_SOURCE, headerRules } from "./header-rules";

/** The value Next sends for `key` on `path`: the last matching rule that sets it wins. */
function effective(env: NodeJS.ProcessEnv, path: string, key: string): string | undefined {
  let value: string | undefined;
  for (const rule of headerRules(env)) {
    const prefix = rule.source.replace(/\/:path\*$/, "");
    if (prefix !== "" && path !== prefix && !path.startsWith(`${prefix}/`)) continue;
    for (const header of rule.headers) if (header.key.toLowerCase() === key.toLowerCase()) value = header.value;
  }
  return value;
}

const PROD = { NODE_ENV: "production", NIVAS_ENV: "production", NEXT_PUBLIC_SITE_URL: "https://nivas.example" } as NodeJS.ProcessEnv;
const STAGING = { ...PROD, NIVAS_ENV: "staging" } as NodeJS.ProcessEnv;

describe("next.config headers (W2-QA2-FE1-1)", () => {
  it("keeps no-referrer on /r/{token} in every environment, as the route sets it", () => {
    expect(REDIRECT_HEADERS["Referrer-Policy"]).toBe("no-referrer");
    for (const env of [PROD, STAGING]) {
      expect(effective(env, "/r/abc.def", "Referrer-Policy")).toBe("no-referrer");
    }
    expect(headerRules(PROD).at(-1)?.source).toBe(CLICK_REDIRECT_SOURCE);
  });

  it("leaves the security set's policy everywhere else", () => {
    const policy = effective(PROD, "/properties/x-k7m2x9qa", "Referrer-Policy");
    expect(policy).toBeDefined();
    expect(policy).not.toBe("no-referrer");
    expect(effective(PROD, "/rent/flats-in-pune", "Referrer-Policy")).toBe(policy);
  });

  it("sends noindex outside production only", () => {
    expect(effective(STAGING, "/", "X-Robots-Tag")).toMatch(/noindex/);
    expect(effective(PROD, "/", "X-Robots-Tag")).toBeUndefined();
  });
});
