import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { DEFAULT_CHECKOUT_URL } from "@/lib/security/headers";

import { checkoutScriptUrl } from "./checkout-script";

describe("checkoutScriptUrl (W2-QA2-FE2-5)", () => {
  it("is null while paid plans are off", () => {
    expect(checkoutScriptUrl({})).toBeNull();
    expect(checkoutScriptUrl({ NEXT_PUBLIC_PAID_PLANS: "false" })).toBeNull();
    expect(
      checkoutScriptUrl({
        NEXT_PUBLIC_RAZORPAY_CHECKOUT_URL: "http://localhost:9110/__checkout.js",
      }),
    ).toBeNull();
  });

  it("uses the configured script, else the gateway's default, with paid plans on", () => {
    expect(
      checkoutScriptUrl({
        NEXT_PUBLIC_PAID_PLANS: "true",
        NEXT_PUBLIC_RAZORPAY_CHECKOUT_URL: "http://localhost:9110/__checkout.js",
      }),
    ).toBe("http://localhost:9110/__checkout.js");
    expect(checkoutScriptUrl({ NEXT_PUBLIC_PAID_PLANS: "1" })).toBe(DEFAULT_CHECKOUT_URL);
  });
});

/** Every non-test source file under src. */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !/\.test\./.test(name) ? [path] : [];
  });
}

describe("the gateway's default URL stays out of browser code", () => {
  it("is imported only by server modules", () => {
    const importers = sources("src").filter((path) =>
      /from "@\/lib\/security\/headers"/.test(readFileSync(path, "utf8")),
    );
    for (const path of importers) {
      const source = readFileSync(path, "utf8");
      expect(source.startsWith('import "server-only";'), path).toBe(true);
    }
  });

  it("is named nowhere else in src", () => {
    const naming = sources("src").filter((path) =>
      readFileSync(path, "utf8").includes("razorpay.com"),
    );
    expect(naming).toEqual(["src/lib/security/headers.ts"]);
  });
});
