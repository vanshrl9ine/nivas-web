import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { Relaxations } from "@/lib/api/types-seo";

vi.mock("./get-alerts-button", () => ({
  GetAlertsButton: ({ source }: { source: string }) => createElement("button", { "data-alert": source }, "Get alerts"),
}));

const { alertCriteria, filterCount, helpChips, parsePendingAlert, PENDING_ALERT_TTL_MS } = await import("./alert-criteria");
const { NoResultsHelp } = await import("./no-results-help");

const criteria = {
  city: "Bengaluru",
  listingType: "RENT" as const,
  propertyTypes: ["APARTMENT" as const],
  bedrooms: [3],
  localitySlugs: ["bengaluru-hebbal"],
  maxPrice: 40000,
  page: 2,
  size: 20,
  sort: "NEWEST" as const,
};

const relaxations: Relaxations = {
  total: 0,
  removeFilters: [
    { param: "bedrooms", label: "3 BHK", count: 4 },
    { param: "polygon", label: "Drawn area", count: 9 },
  ],
  widenBudget: { maxPrice: 48000, count: 5 },
  nearbyLocalities: [
    { slug: "bengaluru-hsr-layout", urlSlug: "hsr-layout", name: "HSR Layout", count: 1 },
    { slug: "bengaluru-whitefield", urlSlug: "whitefield", name: "Whitefield", count: 0 },
  ],
};

describe("alerts (FE1-16)", () => {
  it("saves what the page searches, not how it pages or sorts", () => {
    expect(alertCriteria(criteria)).toEqual({
      city: "Bengaluru",
      listingType: "RENT",
      propertyTypes: ["APARTMENT"],
      bedrooms: [3],
      localitySlugs: ["bengaluru-hebbal"],
      maxPrice: 40000,
    });
    expect(alertCriteria({ city: "pune", furnishing: [], q: "" })).toEqual({ city: "pune" });
    expect(filterCount(criteria)).toBe(5);
    expect(filterCount({ city: "jaipur" })).toBe(0);
  });

  it("resumes a pending alert only on the page that asked, within 30 minutes", () => {
    const now = 1_000_000_000;
    const pending = JSON.stringify({ path: "/rent/flats-in-koramangala-bengaluru", source: "landing", name: "x", criteria: {}, frequency: "DAILY", at: now });
    expect(parsePendingAlert(pending, "/rent/flats-in-koramangala-bengaluru", now + 1000)?.source).toBe("landing");
    expect(parsePendingAlert(pending, "/rent/flats-in-pune", now)).toBeNull();
    expect(parsePendingAlert(pending, "/rent/flats-in-koramangala-bengaluru", now + PENDING_ALERT_TTL_MS + 1)).toBeNull();
    expect(parsePendingAlert("{not json", "/x", now)).toBeNull();
    expect(parsePendingAlert(null, "/x", now)).toBeNull();
  });
});

describe("relaxation chips (FE1-16)", () => {
  it("offers each relaxation with the criteria it leads to and its count", () => {
    const chips = helpChips(relaxations, criteria);
    expect(chips.map((c) => [c.key, c.label, c.count])).toEqual([
      ["remove:bedrooms", "Without 3 BHK", 4],
      ["widen", "Widen budget to ₹48,000/month", 5],
      ["locality:bengaluru-hsr-layout", "HSR Layout", 1],
    ]);
    expect(chips[0].criteria).not.toHaveProperty("bedrooms");
    expect(chips[1].criteria.maxPrice).toBe(48000);
    expect(chips[2].criteria.localitySlugs).toEqual(["bengaluru-hsr-layout"]);
    expect(chips.every((c) => c.criteria.page === undefined)).toBe(true);
  });

  it("renders landing chips as nofollow /search links with counts", () => {
    const html = renderToStaticMarkup(createElement(NoResultsHelp, { relaxations, criteria, mode: "landing" }));
    const links = [...html.matchAll(/<a [^>]*>/g)].map((m) => m[0]);
    expect(links).toHaveLength(3);
    for (const link of links) {
      expect(link).toContain('rel="nofollow"');
      expect(link).toMatch(/href="\/search\?/);
    }
    expect(html).toContain("(4)");
    expect(html).toContain('data-alert="no_results"');
    expect(html).not.toContain("bedrooms=3&amp;");
  });

  it("uses plain links in search mode and can leave the alert out", () => {
    const html = renderToStaticMarkup(
      createElement(NoResultsHelp, { relaxations, criteria, mode: "search", showAlert: false }),
    );
    expect(html).not.toContain("nofollow");
    expect(html).not.toContain("data-alert");
    expect(
      renderToStaticMarkup(
        createElement(NoResultsHelp, {
          relaxations: { total: 2, removeFilters: [], widenBudget: null, nearbyLocalities: [] },
          criteria,
          mode: "landing",
          showAlert: false,
        }),
      ),
    ).toBe("");
  });
});
