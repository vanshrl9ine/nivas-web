import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { vitalsEvent, type VitalsMetric } from "./report";

/** FE1-18 acceptance (UAT-233) on fe2's implementation, from the SEO lane's side. */
const metric = (name: string, value: number): VitalsMetric => ({ name, value, rating: "good", id: `v5-${name}`, navigationType: "navigate" });

describe("Web Vitals on the server-rendered public pages (FE1-18, UAT-233)", () => {
  it("types every public template, from the path alone", () => {
    const pages: [string, string][] = [
      ["/", "home"],
      ["/city/bengaluru", "city"],
      ["/city/bengaluru/koramangala", "locality"],
      ["/rent/2-bhk-flats-in-koramangala-bengaluru", "landing"],
      ["/buy/office-spaces-in-pune", "landing"],
      ["/properties/2-bhk-flat-for-rent-in-koramangala-bengaluru-k7m2x9qa", "listing"],
      ["/post-property", "post_property"],
    ];
    for (const [path, pageType] of pages) expect(vitalsEvent(metric("LCP", 1800), path)?.page_type, path).toBe(pageType);
  });

  it("reports LCP, CLS, TTFB, INP and FCP, and nothing about the visitor or the URL", () => {
    for (const name of ["LCP", "CLS", "TTFB", "INP", "FCP"]) {
      const event = vitalsEvent(metric(name, 120), "/rent/flats-in-pune?page=2&utm_campaign=mail#contact");
      expect(event?.metric_name).toBe(name);
      expect(Object.keys(event ?? {}).sort()).toEqual(
        ["metric_id", "metric_name", "navigation_type", "page_type", "rating", "value"].sort(),
      );
      expect(JSON.stringify(event)).not.toMatch(/pune|page=|utm|#|\?|\//);
    }
  });

  it("is mounted once, in the root layout", () => {
    const layout = readFileSync("src/app/layout.tsx", "utf8");
    expect(layout.match(/<WebVitals \/>/g)).toHaveLength(1);
    expect(layout).toContain('from "@/lib/vitals/web-vitals"');
  });
});
