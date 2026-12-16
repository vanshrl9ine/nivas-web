import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { NearbyLocality, SearchStats } from "@/lib/api/types-seo";
import { faqPage, graph } from "@/lib/seo/jsonld";
import { validateJsonLd } from "@/lib/seo/__schemas__/validate";

import { AtAGlance } from "./at-a-glance";
import { GuideFaq } from "./guide-faq";
import { asOfText, FAQ_MAX, FAQ_MIN, glanceRows, guideFaq, type GuidePlace } from "./guide-text";

// The shapes and numbers the mock answers for Koramangala and Indiranagar (§3.12).
const KORAMANGALA: SearchStats = {
  asOf: "2026-12-17",
  live: { rent: 6, sale: 1 },
  medianRentByBhk: [{ bedrooms: 2, median: 47000, count: 5 }],
  salePrice: null,
  typeMix: [
    { propertyType: "APARTMENT", count: 6 },
    { propertyType: "INDEPENDENT_HOUSE", count: 1 },
  ],
  ownerListings: { rent: 5, sale: 1 },
};
const INDIRANAGAR: SearchStats = {
  asOf: "2026-12-17",
  live: { rent: 2, sale: 1 },
  medianRentByBhk: [],
  salePrice: null,
  typeMix: [{ propertyType: "APARTMENT", count: 3 }],
  ownerListings: { rent: 2, sale: 1 },
};
const BENGALURU: SearchStats = {
  asOf: "2026-12-17",
  live: { rent: 15, sale: 5 },
  medianRentByBhk: [
    { bedrooms: 2, median: 43500, count: 8 },
    { bedrooms: 3, median: 61000, count: 4 },
    { bedrooms: 1, median: 22000, count: 3 },
  ],
  salePrice: { min: 6500000, max: 31000000, count: 5 },
  typeMix: [
    { propertyType: "APARTMENT", count: 12 },
    { propertyType: "VILLA", count: 1 },
  ],
  ownerListings: { rent: 12, sale: 4 },
};
const NEARBY: NearbyLocality[] = [
  { slug: "bengaluru-hsr-layout", urlSlug: "hsr-layout", name: "HSR Layout", distanceKm: 3.5, liveListings: 4, medianRent2Bhk: 38000 },
  { slug: "bengaluru-indiranagar", urlSlug: "indiranagar", name: "Indiranagar", distanceKm: 5.1, liveListings: 3, medianRent2Bhk: null },
  { slug: "bengaluru-electronic-city", urlSlug: "electronic-city", name: "Electronic City", distanceKm: 10.7, liveListings: 0, medianRent2Bhk: null },
  { slug: "bengaluru-hebbal", urlSlug: "hebbal", name: "Hebbal", distanceKm: 11.6, liveListings: 1, medianRent2Bhk: 30000 },
];

const kora: GuidePlace = { name: "Koramangala", fullName: "Koramangala, Bengaluru", kind: "locality" };
const indira: GuidePlace = { name: "Indiranagar", fullName: "Indiranagar, Bengaluru", kind: "locality" };
const blr: GuidePlace = { name: "Bengaluru", fullName: "Bengaluru", kind: "city" };

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

describe("at a glance (FE1-14)", () => {
  it("shows exactly the stats numbers with the date", () => {
    expect(asOfText("2026-12-17")).toBe("17 December 2026");
    expect(asOfText("17/12/2026")).toBeNull();
    expect(glanceRows(KORAMANGALA)).toEqual([
      { label: "Homes for rent", value: "6" },
      { label: "Homes for sale", value: "1" },
      { label: "Median rent, 2 BHK", value: "₹47,000 a month (5 listings)" },
      { label: "Listed by owners", value: "5 for rent, 1 for sale" },
      { label: "Property types", value: "6 apartments, 1 independent house" },
    ]);
    const html = text(renderToStaticMarkup(createElement(AtAGlance, { place: kora, stats: KORAMANGALA })));
    expect(html).toContain("Koramangala at a glance");
    expect(html).toContain("₹47,000 a month (5 listings)");
    expect(html).toContain("as of 17 December 2026");
  });

  it("shows the sale range in lakh and crore", () => {
    expect(glanceRows(BENGALURU)).toContainEqual({ label: "Sale prices", value: "₹65 Lakh to ₹3.1 Cr (5 listings)" });
  });

  it("renders nothing when nothing is live", () => {
    const empty = { ...KORAMANGALA, live: { rent: 0, sale: 0 } };
    expect(renderToStaticMarkup(createElement(AtAGlance, { place: kora, stats: empty }))).toBe("");
  });
});

describe("guide FAQ (FE1-14)", () => {
  it("asks 3–6 questions, each answered with a number and the date", () => {
    for (const [place, stats, nearby] of [
      [kora, KORAMANGALA, NEARBY],
      [blr, BENGALURU, []],
      [indira, INDIRANAGAR, NEARBY],
    ] as const) {
      const faq = guideFaq(place, stats, nearby);
      expect(faq.length).toBeGreaterThanOrEqual(FAQ_MIN);
      expect(faq.length).toBeLessThanOrEqual(FAQ_MAX);
      for (const entry of faq) {
        expect(entry.answer).toMatch(/\d/);
        expect(entry.answer).toContain("17 December 2026");
      }
      expect(new Set(faq.map((e) => e.key)).size).toBe(faq.length);
    }
  });

  it("answers from the returned numbers only", () => {
    const faq = guideFaq(kora, KORAMANGALA, NEARBY);
    expect(faq.map((e) => e.key)).toEqual([
      "live_listings",
      "median_rent_2bhk",
      "owner_listings",
      "nearby_localities",
      "property_types",
    ]);
    expect(faq[0].answer).toBe(
      "As of 17 December 2026, 6 homes for rent and 1 home for sale are listed in Koramangala, Bengaluru on Nivas.",
    );
    expect(faq[3].answer).toBe(
      "As of 17 December 2026, the nearest localities with homes listed are HSR Layout (3.5 km away, 4 listings), Indiranagar (5.1 km away, 3 listings) and Hebbal (11.6 km away, 1 listing).",
    );
    // No sale range question without a sale range; no question about a locality with nothing listed.
    expect(faq.map((e) => e.answer).join(" ")).not.toMatch(/Electronic City|sale prices? in/i);
  });

  it("gives a place with fewer than three live listings no FAQ", () => {
    expect(guideFaq(kora, { ...KORAMANGALA, live: { rent: 1, sale: 1 } }, NEARBY)).toEqual([]);
    expect(guideFaq(kora, { ...KORAMANGALA, asOf: "" }, NEARBY)).toEqual([]);
  });

  it("differs between localities", () => {
    const a = guideFaq(kora, KORAMANGALA, NEARBY).map((e) => `${e.question} ${e.answer}`);
    const b = guideFaq(indira, INDIRANAGAR, NEARBY).map((e) => `${e.question} ${e.answer}`);
    expect(a).not.toEqual(b);
    expect(a.filter((entry) => b.includes(entry))).toEqual([]);
  });

  it("keeps FAQPage equal to the visible FAQ, valid, without ratings, reviews or contact details", () => {
    const faq = guideFaq(blr, BENGALURU);
    const node = faqPage(faq);
    expect(validateJsonLd(graph(node))).toEqual([]);
    const html = renderToStaticMarkup(createElement(GuideFaq, { name: "Bengaluru", pageType: "city", entries: faq }));
    expect(html).toContain("data-faq");
    const visible = text(html);
    for (const entry of faq) {
      expect(visible).toContain(`${entry.question} ${entry.answer}`);
    }
    const mainEntity = node.mainEntity as { name: string; acceptedAnswer: { text: string } }[];
    expect(mainEntity.map((q) => [q.name, q.acceptedAnswer.text])).toEqual(faq.map((e) => [e.question, e.answer]));
    const all = `${visible} ${JSON.stringify(node).replace(/"@(type|context)"/g, "")}`;
    expect(all).not.toMatch(/rating|review/i);
    expect(all).not.toMatch(/@|\+91|\b\d{10}\b/);
  });

  it("renders no FAQ section without entries", () => {
    expect(renderToStaticMarkup(createElement(GuideFaq, { name: "X", pageType: "locality", entries: [] }))).toBe("");
  });
});
