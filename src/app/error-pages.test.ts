import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PlaceCity } from "@/lib/api/types-seo";
import { notFoundPathType } from "@/lib/errors/path-type";
import { launchCitySlugs, pickCityLinks, TOP_CITIES } from "@/lib/launch-cities";

const getCities = vi.fn();
vi.mock("@/lib/server/api", () => ({ getCities: () => getCities() }));

function city(slug: string, name: string, active = true): PlaceCity {
  return { slug, name, state: "", latitude: 0, longitude: 0, active, pincodePrefixes: [] };
}

const REGISTRY = [
  city("bengaluru", "Bengaluru"),
  city("chennai", "Chennai"),
  city("jaipur", "Jaipur"),
  city("kochi", "Kochi", false),
  city("mumbai", "Mumbai"),
];

const PHONE = /(\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}/;

async function render404(): Promise<string> {
  const { default: NotFound } = await import("./not-found");
  return renderToStaticMarkup(await NotFound());
}

describe("not-found page", () => {
  beforeEach(() => {
    getCities.mockReset();
    vi.unstubAllEnvs();
  });

  it("offers search, city links and home, with one heading", async () => {
    getCities.mockResolvedValue({ ok: true, data: REGISTRY });
    const html = await render404();
    expect(html).toContain('action="/search"');
    expect(html).toContain('role="search"');
    expect(html).toContain('href="/city/bengaluru"');
    expect(html).toContain('href="/city/mumbai"');
    expect(html).not.toContain('href="/city/kochi"');
    expect(html).toContain('href="/"');
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).not.toMatch(/<title/);
    expect(html).not.toMatch(/Promoted/i);
    expect(html).not.toMatch(PHONE);
  });

  it("links only the launch cities when they are configured", async () => {
    vi.stubEnv("NIVAS_LAUNCH_CITIES", "mumbai, bengaluru");
    getCities.mockResolvedValue({ ok: true, data: REGISTRY });
    const html = await render404();
    expect(html.indexOf("/city/mumbai")).toBeLessThan(html.indexOf("/city/bengaluru"));
    expect(html).not.toContain("/city/chennai");
  });

  it("still renders when the places API is down", async () => {
    getCities.mockRejectedValue(new Error("down"));
    const html = await render404();
    expect(html).toContain('href="/city/bengaluru"');
  });

  it("names itself", async () => {
    const page = await import("./not-found");
    expect(page.metadata.title).toBe("Page not found");
  });
});

describe("pickCityLinks", () => {
  it("falls back to the top cities without a registry", () => {
    expect(pickCityLinks(null, [])).toEqual(TOP_CITIES);
    expect(pickCityLinks([], ["pune"])).toEqual(TOP_CITIES);
  });

  it("caps the list", () => {
    expect(pickCityLinks(REGISTRY, [], 2).map((c) => c.slug)).toEqual(["bengaluru", "chennai"]);
  });

  it("drops launch slugs that are not active cities", () => {
    expect(pickCityLinks(REGISTRY, ["kochi", "jaipur", "atlantis"]).map((c) => c.slug)).toEqual([
      "jaipur",
    ]);
  });

  it("reads NIVAS_LAUNCH_CITIES", () => {
    expect(launchCitySlugs(" Bengaluru,mumbai,,bad slug ")).toEqual(["bengaluru", "mumbai"]);
    expect(launchCitySlugs(undefined)).toEqual([]);
  });
});

describe("notFoundPathType", () => {
  it.each([
    ["/properties/2-bhk-x-k7m2x9qa", "listing"],
    ["/city/atlantis", "city"],
    ["/city/bengaluru/nowhere", "locality"],
    ["/rent/9-bhk-flats-in-pune", "landing"],
    ["/buy/x", "landing"],
    ["/search", "search"],
    ["/dashboard/orders/x", "dashboard"],
    ["/account", "account"],
    ["/privacy", "legal"],
    ["/wp-admin.php", "other"],
    ["", "other"],
  ])("%s is %s", (path, type) => {
    expect(notFoundPathType(path)).toBe(type);
  });
});

describe("error page", () => {
  it("never shows the error message, only the digest", async () => {
    const { default: ErrorPage } = await import("./error");
    const error = Object.assign(new Error("SELECT * FROM users; secret=abc"), { digest: "123456" });
    const html = renderToStaticMarkup(
      createElement(ErrorPage, { error, unstable_retry: () => {} }),
    );
    expect(html).toContain("Something went wrong");
    expect(html).toContain("Reference: 123456");
    expect(html).toContain("Try again");
    expect(html).toContain('href="/city/bengaluru"');
    expect(html).not.toContain("secret");
  });

  it("brings its own document when the root layout fails", async () => {
    const { default: GlobalError } = await import("./global-error");
    const html = renderToStaticMarkup(
      createElement(GlobalError, { error: new Error("boom"), unstable_retry: () => {} }),
    );
    expect(html).toMatch(/^<html/);
    expect(html.match(/<title>/g)).toHaveLength(1);
    expect(html).toContain('content="noindex"');
    expect(html).not.toContain("boom");
  });
});
