import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { PromotedServeItem, SeoPropertySummary } from "@/lib/api/types-seo";

vi.mock("@/components/promoted/promoted-slot", () => ({
  PromotedSlot: ({ item, position, variant }: { item: PromotedServeItem; position: number; variant: string }) =>
    createElement("div", { "data-promoted": item.placementId, "data-position": position, "data-variant": variant }, "Promoted"),
}));

const { ListingsLanding, placePromoted } = await import("./listings-landing");
const { ownerSibling, promotedParamsFor } = await import("./landing-route");

const card = (n: number): SeoPropertySummary =>
  ({
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    ref: null,
    slug: null,
    title: `Organic ${n}`,
    listingType: "RENT",
    propertyType: "APARTMENT",
    price: 20000 + n,
    bedrooms: 2,
    city: "Bengaluru",
    localityName: "Koramangala",
    coverImageUrl: null,
  }) as unknown as SeoPropertySummary;

const promo = (id: string, surface: PromotedServeItem["surface"]): PromotedServeItem =>
  ({
    surface,
    position: 1,
    creativeSlot: `${surface.toLowerCase()}_1`,
    placementId: id,
    impressionToken: `t-${id}`,
    listing: { ...card(99), id: `00000000-0000-4000-8000-0000000000${id}` },
  }) as unknown as PromotedServeItem;

const base = {
  breadcrumbs: [{ name: "Home", href: "/" }, { name: "2 BHK Flats for Rent in Bengaluru" }],
  heading: "2 BHK Flats for Rent in Bengaluru",
  intro: "9 listings of 2 BHK flats for rent in Bengaluru.",
  cards: Array.from({ length: 9 }, (_, i) => card(i + 1)),
  listName: "landing_results" as const,
  page: 1,
  totalPages: 1,
  hrefFor: () => "/rent/2-bhk-flats-in-bengaluru",
};

const render = (props: Partial<Parameters<typeof ListingsLanding>[0]> = {}) =>
  renderToStaticMarkup(createElement(ListingsLanding, { ...base, ...props }));

const promoted = {
  top: [promo("p1", "LOCALITY_TOP"), promo("p2", "SEARCH_TOP"), promo("p3", "SEARCH_TOP"), promo("p4", "SEARCH_TOP")],
  sidebar: [promo("s1", "SEARCH_SIDEBAR")],
};

describe("promoted placement on landings (FE1-10)", () => {
  it("puts two top cards before organic #1, the third after #5 on small screens, the spotlight after #8", () => {
    const { above, third, spotlight } = placePromoted(promoted);
    expect(above.map((p) => [p.item.placementId, p.position])).toEqual([["p1", 1], ["p2", 2]]);
    expect([third?.item.placementId, third?.position]).toEqual(["p3", 3]);
    expect([spotlight?.item.placementId, spotlight?.position]).toEqual(["s1", 4]);

    const html = render({ promoted });
    const order = [...html.matchAll(/data-promoted="(\w+)"|href="\/properties\/0{8}-0000-4000-8000-0{11}(\d)"/g)].map((m) => m[1] ?? `o${m[2]}`);
    expect(order).toEqual(["p1", "p2", "p3", "o1", "o2", "o3", "o4", "o5", "p3", "o6", "o7", "o8", "s1", "o9", "s1"]);
    expect(html).not.toContain("p4");
    expect(html).toContain('aria-label="Spotlight"');
  });

  it("renders no spotlight column when there is no spotlight", () => {
    const html = render({ promoted: { top: promoted.top, sidebar: [] } });
    expect(html).not.toContain("Spotlight");
    expect(html).not.toContain("lg:grid-cols-[minmax(0,1fr)_300px]");
  });

  it("keeps heading, intro and ItemList identical with and without promotion (T-04)", () => {
    const strip = (html: string) => ({
      h1: html.match(/<h1[^>]*>[^<]*<\/h1>/)?.[0],
      intro: html.match(/<p class="max-w-3xl[^>]*>[^<]*<\/p>/)?.[0],
      jsonLd: html.match(/<script type="application\/ld\+json">.*?<\/script>/)?.[0],
    });
    expect(strip(render({ promoted }))).toEqual(strip(render()));
    expect(strip(render()).jsonLd).not.toContain("0000000000p1");
  });

  it("asks for top slots on page 1 only, with the landing's own criteria", () => {
    const search = { city: "bengaluru", listingType: "SALE" as const, propertyTypes: ["APARTMENT" as const], sellerType: "OWNER" as const };
    expect(promotedParamsFor(search, 1)).toEqual({ ...search, surfaces: ["LOCALITY_TOP", "SEARCH_TOP", "SEARCH_SIDEBAR"] });
    expect(promotedParamsFor(search, 2)).toEqual({ ...search, surfaces: ["SEARCH_SIDEBAR"] });
  });
});

describe("by-owner landings (FE1-13)", () => {
  const flats = {
    listingType: "RENT" as const,
    group: "flats" as const,
    bedrooms: null,
    citySlug: "bengaluru",
    localityUrlSlug: null,
    byOwner: false,
  };

  it("links a base landing to its owner-only twin and back", () => {
    expect(ownerSibling(flats)).toEqual({ label: "Only owner listings", href: "/rent/flats-in-bengaluru-by-owner" });
    expect(ownerSibling({ ...flats, bedrooms: 2, localityUrlSlug: "koramangala", byOwner: true })).toEqual({
      label: "All listings, owners and agents",
      href: "/rent/2-bhk-flats-in-koramangala-bengaluru",
    });
  });

  it("has no owner twin where the grammar has none (offices, shops)", () => {
    expect(ownerSibling({ ...flats, group: "office-spaces" })).toBeNull();
  });

  it("renders the sibling as a followed link under the intro", () => {
    const html = render({ siblingLink: { label: "Only owner listings", href: "/rent/flats-in-bengaluru-by-owner" } });
    const link = html.match(/<a[^>]*href="\/rent\/flats-in-bengaluru-by-owner"[^>]*>/)?.[0] ?? "";
    expect(link).not.toBe("");
    expect(link).not.toContain("nofollow");
    expect(html.indexOf("Only owner listings")).toBeGreaterThan(html.indexOf(base.intro));
  });
});

describe("About promoted listings on landings (PL-4, W2-QA2-FE2-1)", () => {
  const about = (markup: string) => markup.match(/About promoted listings/g)?.length ?? 0;

  it("appears once when the page shows any promoted card, in whichever slot", () => {
    expect(about(render({ promoted }))).toBe(1);
    expect(about(render({ promoted: { top: [], sidebar: [promo("s1", "SEARCH_SIDEBAR")] } }))).toBe(1);
    expect(about(render({ promoted: { top: [promo("p1", "LOCALITY_TOP")], sidebar: [] } }))).toBe(1);
  });

  it("is absent without promoted cards and sits outside every link", () => {
    expect(about(render())).toBe(0);
    expect(about(render({ promoted: { top: [], sidebar: [] } }))).toBe(0);
    const markup = render({ promoted });
    expect(markup).not.toMatch(/<a\b(?:(?!<\/a>)[\s\S])*About promoted listings/);
  });
});
