import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { SeoSeller } from "@/lib/api/types-seo";

vi.mock("next/navigation", () => ({
  usePathname: () => "/properties/2-bhk-apartment-for-rent-in-koramangala-bengaluru-k7m2x9qa",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ user: null, loading: false, updateUser: vi.fn() }),
}));

import { barPrice, StickyContactBar, type StickyBarListing } from "./sticky-contact-bar";

const seller: SeoSeller = {
  displayName: "Priya S.",
  type: "OWNER",
  phoneVerified: true,
  agencyName: null,
  reraNumber: null,
  reraState: null,
};

const listing: StickyBarListing = {
  id: "19574e64-c30e-413e-8464-0b9e785fc5af",
  ref: "k7m2x9qa",
  slug: "2-bhk-apartment-for-rent-in-koramangala-bengaluru",
  title: "2 BHK in Koramangala",
  status: "ACTIVE",
  listingType: "RENT",
  propertyType: "APARTMENT",
  price: 45000,
  bedrooms: 2,
  city: { slug: "bengaluru", name: "Bengaluru", state: "Karnataka" },
  locality: { slug: "bengaluru-koramangala", urlSlug: "koramangala", name: "Koramangala" },
  contactPreference: "PHONE_AND_ENQUIRY",
  seller,
};

const render = (overrides: Partial<StickyBarListing> = {}) =>
  renderToStaticMarkup(createElement(StickyContactBar, { listing: { ...listing, ...overrides } }));

const visibleText = (markup: string) =>
  markup.replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]+>/g, " ");

describe("StickyContactBar (FE2-04)", () => {
  it("is in the server HTML, shown, for phones only", () => {
    const markup = render();
    expect(markup).toContain('data-sticky-contact-bar="shown"');
    expect(markup).toMatch(/class="fixed inset-x-0 bottom-0[^"]*md:hidden/);
    expect(markup).toContain("env(safe-area-inset-bottom)");
  });

  it("reserves its height in the page flow so nothing ends up underneath it", () => {
    expect(render()).toMatch(/<div aria-hidden="true" class="h-\[calc\([^"]*md:hidden"><\/div>/);
  });

  it("shows the rent per month with Show phone, Enquire and More, each 44 px tall", () => {
    const markup = render();
    const text = visibleText(markup);
    expect(text).toContain("₹45,000");
    expect(text).toContain("/month");
    expect(text).toContain("Show phone");
    expect(text).toContain("Enquire");
    expect(markup).toContain('aria-label="More options"');
    const buttons = markup.match(/<button[^>]*>/g) ?? [];
    expect(buttons).toHaveLength(3);
    for (const button of buttons) expect(button).toMatch(/\b(h-11|size-11)\b/);
  });

  it("never holds a phone number before a reveal", () => {
    const markup = render();
    expect(visibleText(markup)).not.toMatch(/\d(?:[\s().-]{0,2}\d){9,}/);
    expect(markup).not.toContain("tel:");
  });

  it("names the agent on an agent's listing", () => {
    expect(render({ seller: { ...seller, type: "AGENT" } })).toContain(
      'aria-label="Contact the agent"',
    );
  });

  it("offers only Enquire when the seller takes enquiries only", () => {
    const text = visibleText(render({ contactPreference: "ENQUIRY_ONLY" }));
    expect(text).not.toContain("Show phone");
    expect(text).toContain("Enquire");
  });

  it("offers only Enquire, as the primary button, for an unverified seller (DEC-64)", () => {
    const markup = render({ seller: { ...seller, phoneVerified: false } });
    expect(visibleText(markup)).not.toContain("Show phone");
    const enquire = (markup.match(/<button[^>]*>(?:(?!<\/button>)[\s\S])*Enquire/) ?? [""])[0];
    expect(enquire).toContain("bg-primary");
    // With a number to show, Enquire is the secondary button.
    const verified = (render().match(/<button[^>]*>(?:(?!<\/button>)[\s\S])*Enquire/) ?? [""])[0];
    expect(verified).not.toContain("bg-primary");
  });

  it("is absent on a listing that is not live", () => {
    expect(render({ status: "SOLD" as StickyBarListing["status"] })).toBe("");
  });
});

describe("barPrice", () => {
  it("puts the rent unit on its own line and leaves a sale price alone", () => {
    expect(barPrice({ price: 45000, listingType: "RENT" })).toEqual({
      amount: "₹45,000",
      unit: "/month",
    });
    expect(barPrice({ price: 15400000, listingType: "SALE" })).toEqual({
      amount: "₹1.54 Cr",
      unit: null,
    });
  });
});
