import { describe, expect, it } from "vitest";

import { contentSecurityPolicy, isFlagOn, originOf, securityHeaders } from "./headers";

type Env = Record<string, string | undefined>;

/** The directives of a CSP as a map from name to its source list. */
function directives(csp: string): Map<string, string[]> {
  return new Map(
    csp.split(";").map((part) => {
      const [name, ...sources] = part.trim().split(/\s+/);
      return [name, sources] as const;
    }),
  );
}

function header(env: Env, key: string): string | undefined {
  return securityHeaders(env).find((h) => h.key === key)?.value;
}

const PROD: Env = {
  NODE_ENV: "production",
  NEXT_PUBLIC_API_BASE_URL: "https://api.nivas.example",
};

describe("securityHeaders", () => {
  it("sends the tech-design §7.1 set", () => {
    const keys = securityHeaders(PROD).map((h) => h.key);
    expect(keys).toEqual([
      "Strict-Transport-Security",
      "X-Content-Type-Options",
      "Referrer-Policy",
      "Permissions-Policy",
      "X-Frame-Options",
      "Content-Security-Policy",
    ]);
    expect(header(PROD, "Strict-Transport-Security")).toBe("max-age=63072000; includeSubDomains");
    expect(header(PROD, "X-Content-Type-Options")).toBe("nosniff");
    expect(header(PROD, "Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(header(PROD, "X-Frame-Options")).toBe("DENY");
    expect(header(PROD, "Permissions-Policy")).toBe(
      "geolocation=(self), camera=(), microphone=(), payment=(), usb=()",
    );
  });

  it("never sends X-Powered-By (next.config turns it off; nothing here adds it)", () => {
    expect(securityHeaders(PROD).some((h) => /powered/i.test(h.key))).toBe(false);
  });

  it("has no line breaks in any value", () => {
    const env: Env = { ...PROD, NEXT_PUBLIC_PAID_PLANS: "true", NEXT_PUBLIC_MAP_TILES_URL: "https://{s}.tiles.example/{z}/{x}/{y}.png" };
    for (const { value } of securityHeaders(env)) expect(value).not.toMatch(/[\r\n]/);
  });
});

describe("contentSecurityPolicy", () => {
  it("is the static §7.1 policy in production", () => {
    const csp = directives(contentSecurityPolicy(PROD));
    expect(csp.get("default-src")).toEqual(["'self'"]);
    expect(csp.get("script-src")).toEqual(["'self'", "'unsafe-inline'", "https://*.googletagmanager.com"]);
    expect(csp.get("style-src")).toEqual(["'self'", "'unsafe-inline'"]);
    expect(csp.get("font-src")).toEqual(["'self'"]);
    expect(csp.get("img-src")).toEqual(["'self'", "data:", "blob:", "https:", "https://api.nivas.example"]);
    expect(csp.get("frame-src")).toEqual(["'self'"]);
    expect(csp.get("object-src")).toEqual(["'none'"]);
    expect(csp.get("base-uri")).toEqual(["'self'"]);
    expect(csp.get("form-action")).toEqual(["'self'"]);
    expect(csp.get("frame-ancestors")).toEqual(["'none'"]);
    expect(csp.has("upgrade-insecure-requests")).toBe(true);
    expect(contentSecurityPolicy(PROD)).not.toContain("unsafe-eval");
  });

  it("lets Google Analytics load and send hits", () => {
    const csp = directives(contentSecurityPolicy(PROD));
    expect(csp.get("script-src")).toContain("https://*.googletagmanager.com");
    expect(csp.get("connect-src")).toEqual(
      expect.arrayContaining([
        "https://*.google-analytics.com",
        "https://*.analytics.google.com",
        "https://*.googletagmanager.com",
      ]),
    );
  });

  it("lets the browser call the API", () => {
    expect(directives(contentSecurityPolicy(PROD)).get("connect-src")?.slice(0, 2)).toEqual([
      "'self'",
      "https://api.nivas.example",
    ]);
    // The default API base when the variable is unset.
    expect(directives(contentSecurityPolicy({})).get("connect-src")).toContain("http://localhost:8080");
    // The e2e mock.
    const mock = directives(contentSecurityPolicy({ NEXT_PUBLIC_API_BASE_URL: "http://127.0.0.1:9110/" }));
    expect(mock.get("connect-src")).toContain("http://127.0.0.1:9110");
    expect(mock.get("img-src")).toContain("http://127.0.0.1:9110");
  });

  it("does not upgrade requests on a stack whose API is plain http", () => {
    expect(directives(contentSecurityPolicy({ NEXT_PUBLIC_API_BASE_URL: "http://localhost:9110" })).has(
      "upgrade-insecure-requests",
    )).toBe(false);
  });

  it("adds 'unsafe-eval' only in development", () => {
    expect(directives(contentSecurityPolicy({ NODE_ENV: "development" })).get("script-src")).toContain(
      "'unsafe-eval'",
    );
    expect(contentSecurityPolicy({ NODE_ENV: "test" })).not.toContain("unsafe-eval");
  });

  it("allows the media upload origin only when it is set", () => {
    expect(contentSecurityPolicy(PROD)).not.toContain("uploads.nivas.example");
    const csp = directives(
      contentSecurityPolicy({ ...PROD, NEXT_PUBLIC_MEDIA_UPLOAD_ORIGIN: "https://uploads.nivas.example" }),
    );
    expect(csp.get("connect-src")).toContain("https://uploads.nivas.example");
  });

  describe("payment checkout", () => {
    it("has no gateway host with paid plans off", () => {
      for (const flag of [undefined, "", "false", "0", "off"]) {
        const value = contentSecurityPolicy({ ...PROD, NEXT_PUBLIC_PAID_PLANS: flag });
        expect(value).not.toContain("razorpay");
        expect(header({ ...PROD, NEXT_PUBLIC_PAID_PLANS: flag }, "Permissions-Policy")).toContain("payment=()");
      }
    });

    it("allows the gateway's script, frames and API with paid plans on", () => {
      const csp = directives(contentSecurityPolicy({ ...PROD, NEXT_PUBLIC_PAID_PLANS: "true" }));
      expect(csp.get("script-src")).toContain("https://checkout.razorpay.com");
      expect(csp.get("frame-src")).toEqual(
        expect.arrayContaining(["https://api.razorpay.com", "https://checkout.razorpay.com"]),
      );
      expect(csp.get("connect-src")).toContain("https://api.razorpay.com");
      expect(header({ ...PROD, NEXT_PUBLIC_PAID_PLANS: "true" }, "Permissions-Policy")).toContain(
        'payment=(self "https://api.razorpay.com" "https://checkout.razorpay.com")',
      );
    });

    it("takes the checkout script origin from NEXT_PUBLIC_RAZORPAY_CHECKOUT_URL (the e2e stand-in)", () => {
      const csp = directives(
        contentSecurityPolicy({
          NEXT_PUBLIC_API_BASE_URL: "http://localhost:9110",
          NEXT_PUBLIC_PAID_PLANS: "1",
          NEXT_PUBLIC_RAZORPAY_CHECKOUT_URL: "http://localhost:9110/__checkout.js",
        }),
      );
      expect(csp.get("script-src")).toContain("http://localhost:9110");
    });
  });

  describe("map tiles", () => {
    it("adds nothing without a tile template", () => {
      expect(contentSecurityPolicy(PROD)).not.toContain("tile");
    });

    it("allows the tile host in img-src and connect-src when set", () => {
      const csp = directives(
        contentSecurityPolicy({ ...PROD, NEXT_PUBLIC_MAP_TILES_URL: "https://tile.example.org/{z}/{x}/{y}.png" }),
      );
      expect(csp.get("img-src")).toContain("https://tile.example.org");
      expect(csp.get("connect-src")).toContain("https://tile.example.org");
    });

    it("turns a {s} subdomain template into a wildcard host", () => {
      const csp = directives(
        contentSecurityPolicy({ ...PROD, NEXT_PUBLIC_MAP_TILES_URL: "https://{s}.tile.example.org/{z}/{x}/{y}.png" }),
      );
      expect(csp.get("img-src")).toContain("https://*.tile.example.org");
    });
  });

  it("ignores values that are not plain http(s) origins", () => {
    const hostile = [
      "javascript:alert(1)",
      "https://evil.example; script-src *",
      "https://user:pass@evil.example",
      "https://*.evil.example",
      "data:text/html,x",
      "https://evil.example\nX-Injected: 1",
    ];
    for (const value of hostile) {
      const csp = contentSecurityPolicy({ ...PROD, NEXT_PUBLIC_MEDIA_UPLOAD_ORIGIN: value });
      expect(csp).toBe(contentSecurityPolicy(PROD));
    }
  });
});

describe("helpers", () => {
  it("reads flags", () => {
    expect(["true", "TRUE", "1", "on", "yes", " true "].every(isFlagOn)).toBe(true);
    expect([undefined, "", "false", "0", "no", "off", "maybe"].some(isFlagOn)).toBe(false);
  });

  it("extracts origins", () => {
    expect(originOf("https://API.Example.com:8443/api/v1?x=1")).toBe("https://api.example.com:8443");
    expect(originOf("http://localhost:9110")).toBe("http://localhost:9110");
    expect(originOf("ftp://example.com")).toBeNull();
    expect(originOf(undefined)).toBeNull();
  });
});
