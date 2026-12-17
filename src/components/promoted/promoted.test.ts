import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

let pathname = "/search";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

// What each card asks its listing link to report (W1-FE2-4).
const linkTracks = vi.hoisted(() => [] as (boolean | undefined)[]);
vi.mock("@/components/listing/tracked-link", async () => {
  const react = await vi.importActual<typeof import("react")>("react");
  return {
    TrackedLink: (props: { href: string; track?: boolean; children: React.ReactNode }) => {
      linkTracks.push(props.track);
      return react.createElement("a", { href: props.href }, props.children);
    },
  };
});

import { promotedItem } from "@/lib/placements/fixtures.test-helpers";

import { readFileSync } from "node:fs";

import { AboutPromotedListings } from "./about-promoted";
import { PROMOTED_CHIP_COLORS, PROMOTED_EXPLANATION, PromotedChip } from "./promoted-chip";
import { PromotedSlot, promotionAllowedOn } from "./promoted-slot";

const html = (variant: "card" | "spotlight" | "rail", item = promotedItem()) =>
  renderToStaticMarkup(
    createElement(PromotedSlot, { item, position: 1, listName: "search_results", variant }),
  );

/** WCAG relative luminance and contrast ratio. */
function contrast(foreground: string, background: string): number {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [a, b] = [luminance(foreground), luminance(background)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

describe("PromotedChip (PL-4)", () => {
  it("says Promoted in text, with the explanation", () => {
    const markup = renderToStaticMarkup(createElement(PromotedChip));
    expect(markup).toContain(">Promoted<");
    expect(markup).toContain(`title="${PROMOTED_EXPLANATION}"`);
    expect(markup).toContain(PROMOTED_EXPLANATION);
  });

  it("has at least 4.5:1 contrast", () => {
    expect(
      contrast(PROMOTED_CHIP_COLORS.text, PROMOTED_CHIP_COLORS.background),
    ).toBeGreaterThanOrEqual(4.5);
    const markup = renderToStaticMarkup(createElement(PromotedChip));
    expect(markup).toContain(`bg-[${PROMOTED_CHIP_COLORS.background}]`);
    expect(markup).toContain("text-white");
  });
});

describe("AboutPromotedListings (PL-4, W2-QA2-FE2-1)", () => {
  it("is a real button named About promoted listings", () => {
    const markup = renderToStaticMarkup(createElement(AboutPromotedListings));
    expect(markup).toMatch(
      /<button[^>]*>(?:(?!<\/button>)[\s\S])*About promoted listings<\/button>/,
    );
    expect(PROMOTED_EXPLANATION).toBe(
      "Sellers pay to show this home here. It matches your search.",
    );
  });

  it("is mounted once on the search page, whenever it shows promoted homes", () => {
    const source = readFileSync("src/app/search/search-view.tsx", "utf8");
    expect(source.match(/<AboutPromotedListings \/>/g)).toHaveLength(1);
  });
});

describe("PromotedSlot", () => {
  beforeEach(() => {
    pathname = "/search";
  });

  it("renders the card labelled Promoted next to the price, linked to the listing", () => {
    const markup = html("card");
    expect(markup).toContain('data-promoted-slot="search_top_1"');
    expect(markup).toContain("Promoted");
    expect(markup).toContain(
      'href="/properties/2-bhk-apartment-for-rent-in-koramangala-bengaluru-b1r2k0a1"',
    );
    expect(markup).not.toContain("v1.");
  });

  it("renders the spotlight with the facts and an accessible name", () => {
    const markup = html(
      "spotlight",
      promotedItem({ surface: "SEARCH_SIDEBAR", creativeSlot: "search_sidebar_1" }),
    );
    expect(markup).toContain('aria-label="Promoted: 2 BHK apartment in Koramangala"');
    expect(markup).toContain("2 BHK · Apartment · 1,100 sq.ft · Semi furnished");
    expect(markup).toContain("View home");
    expect(markup).toContain("Promoted");
  });

  it("renders the rail card", () => {
    expect(
      html("rail", promotedItem({ surface: "SIMILAR_RAIL", creativeSlot: "similar_rail_1" })),
    ).toContain('data-variant="rail"');
  });

  it("leaves select_item to organic cards: a promoted card reports only select_promotion", () => {
    linkTracks.length = 0;
    html("card");
    html("rail", promotedItem({ surface: "SIMILAR_RAIL", creativeSlot: "similar_rail_1" }));
    expect(linkTracks).toEqual([false, false]);
  });

  it("hands the client view only the card's fields, never the seller's title (W1-FE2-1)", () => {
    const item = promotedItem();
    const leaky = {
      ...item,
      listing: { ...item.listing, title: "Call 98765 43210", description: "Owner Ravi" },
    };
    const element = PromotedSlot({ item: leaky, position: 1, listName: "search_results" });
    const props = JSON.stringify((element as { props: unknown }).props);
    expect(props).not.toMatch(/98765|Ravi|description|"latitude":12|"OWNER"/);
    expect(props).toContain('"title":""');
    expect(props).toContain(item.listing.id);
  });

  it("shows the alert sponsor's generated headline, not the seller's title", () => {
    pathname = "/notifications";
    const markup = renderToStaticMarkup(
      createElement(PromotedSlot, {
        item: promotedItem({ surface: "ALERT_EMAIL", creativeSlot: "alert_email_1" }),
        position: 1,
        listName: "alert_inapp",
        variant: "alert",
      }),
    );
    expect(markup).toContain("2 BHK Apartment for Rent in Koramangala, Bengaluru");
    expect(markup).not.toContain("Forum Mall");
  });

  it("renders nothing for an item it could not count", () => {
    expect(html("card", promotedItem({ impressionToken: "" }))).toBe("");
  });

  it("renders nothing on private pages, except the alert sponsor in notifications (T-01)", () => {
    for (const path of [
      "/dashboard",
      "/account",
      "/shortlist",
      "/saved-searches",
      "/admin",
      "/login",
      "/enquiries",
    ]) {
      pathname = path;
      expect(html("card"), path).toBe("");
    }
    pathname = "/notifications";
    expect(html("card")).not.toBe("");
  });

  it("knows where promotion is allowed", () => {
    expect(promotionAllowedOn("/rent/flats-in-pune")).toBe(true);
    expect(promotionAllowedOn("/dashboard/orders")).toBe(false);
    expect(promotionAllowedOn("/notifications")).toBe(true);
    expect(promotionAllowedOn(null)).toBe(true);
  });
});
