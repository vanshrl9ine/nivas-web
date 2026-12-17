/**
 * The components and helpers other lanes mount (backlog §1.4), used exactly
 * as their consumers will. If a signature drifts, this stops compiling.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// The listing page renders these under the app router and the root layout's
// AuthProvider; the test gives them the same surroundings.
vi.mock("next/navigation", () => ({
  usePathname: () =>
    "/properties/3-bhk-independent-house-for-sale-in-koramangala-bengaluru-k7m2x9qa",
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(),
}));

import { ContactCard } from "@/components/contact/contact-card";
import { StickyContactBar } from "@/components/contact/sticky-contact-bar";
import { PromotedChip, PROMOTED_EXPLANATION } from "@/components/promoted/promoted-chip";
import { PromotedSlot } from "@/components/promoted/promoted-slot";
import { ReportListingButton } from "@/components/report/report-listing-button";
import { SiteFooter } from "@/components/site-footer";
import type { PromotedServeItem, SeoListingDetail, SeoSeller } from "@/lib/api/types-seo";
import { AuthProvider } from "@/lib/auth-context";
import { securityHeaders, type Header } from "@/lib/security/headers";

const seller: SeoSeller = {
  displayName: "Priya S.",
  type: "OWNER",
  phoneVerified: false,
  agencyName: null,
  reraNumber: null,
  reraState: null,
};

/** The SEO detail (§3.2) as fe1's listing page passes it. */
const detail: SeoListingDetail = {
  id: "19574e64-c30e-413e-8464-0b9e785fc5af",
  ref: "k7m2x9qa",
  slug: "3-bhk-independent-house-for-sale-in-koramangala-bengaluru",
  status: "ACTIVE",
  listingType: "SALE",
  propertyType: "INDEPENDENT_HOUSE",
  title: "Sunlit 3 BHK near the metro in Koramangala",
  description: null,
  price: 15400000,
  pricePerSqft: 11719.94,
  maintenanceMonthly: null,
  securityDeposit: null,
  priceNegotiable: false,
  availableFrom: "2027-01-01",
  bedrooms: 3,
  bathrooms: 3,
  balconies: 1,
  furnishing: "SEMI_FURNISHED",
  carpetAreaSqft: 1314,
  builtUpAreaSqft: 1500,
  floorNumber: 1,
  totalFloors: 2,
  ageYears: 5,
  facing: "EAST",
  possessionStatus: "READY_TO_MOVE",
  tenantPreference: null,
  reraId: null,
  city: { slug: "bengaluru", name: "Bengaluru", state: "Karnataka" },
  locality: { slug: "bengaluru-koramangala", urlSlug: "koramangala", name: "Koramangala" },
  addressVisibility: "PRIVATE",
  addressLine: null,
  pincode: "560034",
  latitude: 12.94,
  longitude: 77.63,
  amenities: ["LIFT", "PARKING"],
  images: [],
  seller,
  contactPreference: "PHONE_AND_ENQUIRY",
  publishedAt: "2026-12-10T09:00:00Z",
  updatedAt: "2026-12-16T14:06:43Z",
  expiresAt: "2027-03-10T09:00:00Z",
};

const item: PromotedServeItem = {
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
/** The text a visitor reads: icons (SVG path data is all digits) and attributes removed. */
const visibleText = (markup: string) =>
  markup.replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]+>/g, " ");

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
    // The root layout's AuthProvider wraps all three on the page; the report
    // button asks it whether the viewer is the seller (PM-SELLER-10).
    const markup = html(
      createElement(
        AuthProvider,
        null,
        createElement(ContactCard, { listing: detail, seller: detail.seller }),
        createElement(StickyContactBar, { listing: detail }),
        createElement(ReportListingButton, { listingId: detail.id }),
      ),
    );
    expect(markup).toContain("Report this listing");
    expect(visibleText(markup)).not.toMatch(PHONE);
    expect(markup).not.toContain("tel:");
    expect(markup).not.toContain("wa.me");
  });

  it("takes a serve item for a promoted slot", () => {
    for (const variant of ["card", "spotlight", "rail"] as const) {
      expect(() =>
        html(
          createElement(PromotedSlot, { item, position: 1, listName: "search_results", variant }),
        ),
      ).not.toThrow();
    }
  });

  it("gives next.config.ts a list of headers from the environment", () => {
    const headers: Header[] = securityHeaders(process.env);
    expect(Array.isArray(headers)).toBe(true);
    expect(Array.isArray(securityHeaders())).toBe(true);
  });
});
