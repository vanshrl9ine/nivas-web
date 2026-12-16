/**
 * The components and helpers other lanes mount (backlog §1.4), used exactly
 * as their consumers will. If a signature drifts, this stops compiling.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ContactCard } from "@/components/contact/contact-card";
import { StickyContactBar } from "@/components/contact/sticky-contact-bar";
import { PromotedChip, PROMOTED_EXPLANATION } from "@/components/promoted/promoted-chip";
import { PromotedSlot } from "@/components/promoted/promoted-slot";
import { ReportListingButton } from "@/components/report/report-listing-button";
import { SiteFooter } from "@/components/site-footer";
import type { PromotedItem, PublicSeller } from "@/lib/api/types";
import { securityHeaders, type Header } from "@/lib/security/headers";

/** A slice of the SEO detail (§3.2), as the detail page passes it. */
const detail = {
  id: "19574e64-c30e-413e-8464-0b9e785fc5af",
  ref: "k7m2x9qa",
  slug: "3-bhk-independent-house-for-sale-in-koramangala-bengaluru",
  status: "ACTIVE" as const,
  listingType: "SALE" as const,
  propertyType: "INDEPENDENT_HOUSE" as const,
  title: "Sunlit 3 BHK near the metro in Koramangala",
  price: 15400000,
  bedrooms: 3,
  city: { slug: "bengaluru", name: "Bengaluru", state: "Karnataka" },
  locality: { slug: "bengaluru-koramangala", urlSlug: "koramangala", name: "Koramangala" },
  contactPreference: "PHONE_AND_ENQUIRY" as const,
  pincode: "560034",
};

const seller: PublicSeller = {
  displayName: "Priya S.",
  type: "OWNER",
  phoneVerified: false,
  agencyName: null,
  reraNumber: null,
  reraState: null,
};

const item: PromotedItem = {
  surface: "SEARCH_TOP",
  position: 1,
  creativeSlot: "search_top_1",
  placementId: "pl-1",
  impressionToken: "v1.payload.sig",
  listing: {
    id: detail.id,
    ref: detail.ref,
    slug: "2-bhk-apartment-for-rent-in-koramangala-bengaluru",
    citySlug: "bengaluru",
    localitySlug: "bengaluru-koramangala",
    localityUrlSlug: "koramangala",
    sellerType: "OWNER",
    title: "2 BHK in Koramangala",
    listingType: "RENT",
    propertyType: "APARTMENT",
    price: 63500,
    pricePerSqft: null,
    bedrooms: 2,
    bathrooms: 2,
    areaSqft: 900,
    furnishing: "SEMI_FURNISHED",
    localityName: "Koramangala",
    city: "Bengaluru",
    latitude: 12.94,
    longitude: 77.63,
    verified: false,
    possessionStatus: null,
    priceDropPercent: null,
    imageCount: 4,
    coverImageUrl: null,
    viewCount: 0,
    publishedAt: null,
    distanceKm: null,
    score: null,
  },
};

const html = (element: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(element);
const PHONE = /\d(?:[\s().-]{0,2}\d){9,}/;

describe("shared contracts other lanes mount", () => {
  it("renders the footer with no props", () => {
    expect(html(createElement(SiteFooter))).toContain("<footer");
  });

  it("labels a promoted card in words and explains it", () => {
    const chip = html(createElement(PromotedChip));
    expect(chip).toContain(">Promoted<");
    expect(chip).toContain(PROMOTED_EXPLANATION);
  });

  it("takes the detail page's listing and seller, and never prints a phone number", () => {
    const markup =
      html(createElement(ContactCard, { listing: detail, seller })) +
      html(createElement(StickyContactBar, { listing: detail })) +
      html(createElement(ReportListingButton, { listingId: detail.id }));
    expect(markup).not.toMatch(PHONE);
  });

  it("takes a serve item for a promoted slot", () => {
    for (const variant of ["card", "spotlight", "rail"] as const) {
      expect(() =>
        html(createElement(PromotedSlot, { item, position: 1, listName: "search_results", variant })),
      ).not.toThrow();
    }
  });

  it("gives next.config.ts a list of headers from the environment", () => {
    const headers: Header[] = securityHeaders(process.env);
    expect(Array.isArray(headers)).toBe(true);
    expect(Array.isArray(securityHeaders())).toBe(true);
  });
});
