import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const revalidatePath = vi.fn();
const getCities = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath: (...args: unknown[]) => revalidatePath(...args) }));
vi.mock("@/lib/server/api", () => ({ getCities: () => getCities() }));

const route = await import("./route");
const { configuredRevalidateKey, revalidateKeyMatches, warmUpPaths } = await import("@/lib/server/revalidate");

const KEY = "k".repeat(16) + "0123456789abcdef"; // 32 characters
const post = (key?: string) =>
  route.POST(new Request("http://web.test/api/internal/revalidate", { method: "POST", headers: key === undefined ? {} : { "X-Nivas-Revalidate-Key": key } }));
const cities = (...slugs: string[]) => ({ ok: true, data: slugs.map((slug) => ({ slug, name: slug, active: true })) });

beforeEach(() => {
  getCities.mockResolvedValue(cities("bengaluru", "pune"));
});

afterEach(() => {
  revalidatePath.mockReset();
  getCities.mockReset();
  vi.unstubAllEnvs();
});

async function expectNotFound(response: Response) {
  expect(response.status).toBe(404);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(response.headers.get("X-Robots-Tag")).toBe("noindex");
  expect(await response.text()).toBe("Not Found");
  expect(revalidatePath).not.toHaveBeenCalled();
}

describe("POST /api/internal/revalidate auth (DEC-111)", () => {
  it("answers 404 when no key is configured, even to a request that sends one", async () => {
    vi.stubEnv("NIVAS_REVALIDATE_KEY", "");
    await expectNotFound(await post(KEY));
    await expectNotFound(await post());
  });

  it("treats a configured key shorter than 32 characters as no key", async () => {
    vi.stubEnv("NIVAS_REVALIDATE_KEY", "short-key-31-characters-long-xxx".slice(0, 31));
    await expectNotFound(await post("short-key-31-characters-long-xxx".slice(0, 31)));
    expect(configuredRevalidateKey({ NIVAS_REVALIDATE_KEY: "x".repeat(31) })).toBeNull();
    expect(configuredRevalidateKey({ NIVAS_REVALIDATE_KEY: "x".repeat(32) })).toBe("x".repeat(32));
  });

  it("answers 404 to a missing or wrong key, the same as to an unknown route", async () => {
    vi.stubEnv("NIVAS_REVALIDATE_KEY", KEY);
    await expectNotFound(await post());
    await expectNotFound(await post(`${KEY}x`));
    await expectNotFound(await post(KEY.slice(0, -1)));
    await expectNotFound(await post(KEY.toUpperCase()));
  });

  it("answers every other method with the same 404, never a 405", async () => {
    vi.stubEnv("NIVAS_REVALIDATE_KEY", KEY);
    for (const method of ["GET", "HEAD", "PUT", "PATCH", "DELETE", "OPTIONS"] as const) {
      await expectNotFound(route[method]());
    }
  });

  it("compares keys of any length without throwing", () => {
    expect(revalidateKeyMatches(KEY, KEY)).toBe(true);
    expect(revalidateKeyMatches("", KEY)).toBe(false);
    expect(revalidateKeyMatches(null, KEY)).toBe(false);
    expect(revalidateKeyMatches("x".repeat(500), KEY)).toBe(false);
  });
});

describe("POST /api/internal/revalidate paths (DEC-111)", () => {
  beforeEach(() => vi.stubEnv("NIVAS_REVALIDATE_KEY", KEY));

  it("revalidates / and every city home, and lists them, never cached or indexed", async () => {
    getCities.mockResolvedValue(cities("pune", "bengaluru", "gurugram"));
    const response = await post(KEY);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex");
    expect(await response.json()).toEqual({ revalidated: ["/", "/city/bengaluru", "/city/gurugram", "/city/pune"] });
    expect(revalidatePath.mock.calls).toEqual([["/", undefined], ["/city/bengaluru", undefined], ["/city/gurugram", undefined], ["/city/pune", undefined]]);
  });

  it("falls back to every city home through the route pattern when the city list cannot be read", async () => {
    getCities.mockRejectedValue(new Error("upstream down"));
    expect(await (await post(KEY)).json()).toEqual({ revalidated: ["/", "/city/[city]"] });
    expect(revalidatePath).toHaveBeenCalledWith("/city/[city]", "page");
  });

  it("skips anything in the city list that is not a slug", () => {
    expect(warmUpPaths(["pune", "../admin", "Pune", "pune"])).toEqual([{ path: "/" }, { path: "/city/pune" }]);
  });
});

describe("crawlers never see it", () => {
  it("is under the disallowed /api/ and in no sitemap", async () => {
    const { DISALLOWED_PATHS } = await import("@/lib/seo/robots");
    const { STATIC_PAGES } = await import("@/lib/seo/static-pages");
    expect(DISALLOWED_PATHS).toContain("/api/");
    expect(JSON.stringify(STATIC_PAGES)).not.toContain("/api");
  });
});

describe("the revalidate key stays on the server", () => {
  function sourceFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return sourceFiles(path);
      return /\.(?:ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
    });
  }

  it("is read only by server-only code and is never a NEXT_PUBLIC_ variable", () => {
    const readers = sourceFiles("src").filter((file) => readFileSync(file, "utf8").includes("NIVAS_REVALIDATE_KEY"));
    expect(readers).toEqual(["src/lib/server/revalidate.ts"]);
    expect(readFileSync(readers[0], "utf8")).toMatch(/^import "server-only";/);
    for (const file of sourceFiles("src")) {
      const text = readFileSync(file, "utf8");
      expect(text, file).not.toMatch(/NEXT_PUBLIC_[A-Z_]*REVALIDATE/);
      if (/^["']use client["']/.test(text)) expect(text, file).not.toMatch(/@\/lib\/server\/revalidate|X-Nivas-Revalidate-Key/);
    }
  });
});
