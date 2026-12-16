import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { PropertySummary } from "@/lib/api/types";

import { TrackedLink } from "./listing/tracked-link";
import { cardHeadline, PropertyCard } from "./property-card";

const SUMMARY = {
  id: "926c77aa-7754-498b-aecb-9ae8eff2045c",
  ref: "b1r2k0a1",
  slug: "2-bhk-apartment-for-rent-in-koramangala-bengaluru",
  title: "Call 9876543210 now, owner@example.com",
  listingType: "RENT",
  propertyType: "APARTMENT",
  price: 63500,
  bedrooms: 2,
  bathrooms: 2,
  areaSqft: 1100,
  localityName: "Koramangala",
  city: "Bengaluru",
  coverImageUrl: "https://media.nivas.in/b1/1.jpg",
  publishedAt: "2026-12-01T10:00:00Z",
} as unknown as PropertySummary & { ref: string; slug: string };

afterEach(() => vi.unstubAllEnvs());

describe("PropertyCard (server form)", () => {
  it("heads the card with the generated headline, never the seller's title", () => {
    expect(cardHeadline(SUMMARY)).toBe("2 BHK Apartment for Rent in Koramangala, Bengaluru");
    const html = renderToStaticMarkup(createElement(PropertyCard, { summary: SUMMARY, position: 0, listName: "landing_results" }));
    expect(html).toContain("2 BHK Apartment for Rent in Koramangala, Bengaluru");
    expect(html).not.toMatch(/9876543210|owner@example\.com/);
    expect(html).toContain('href="/properties/2-bhk-apartment-for-rent-in-koramangala-bengaluru-b1r2k0a1"');
  });

  it("serves the cover through next/image with sizes, or plain when the host isn't configured", () => {
    const plain = renderToStaticMarkup(createElement(PropertyCard, { summary: SUMMARY, position: 0, listName: "x" }));
    expect(plain).toContain('src="https://media.nivas.in/b1/1.jpg"');
    vi.stubEnv("NIVAS_IMAGE_HOSTS", "media.nivas.in");
    const optimised = renderToStaticMarkup(createElement(PropertyCard, { summary: SUMMARY, position: 0, listName: "x", priority: true }));
    expect(optimised).toContain("/_next/image?url=https%3A%2F%2Fmedia.nivas.in%2Fb1%2F1.jpg");
    expect(optimised).toContain('sizes="(min-width: 1024px) 400px, (min-width: 640px) 50vw, 100vw"');
  });

  it("reports select_item by default and not when the promoted slot turns it off", () => {
    const linkOf = (node: ReactNode): ReactElement<{ track?: boolean }> | null => {
      if (!isValidElement(node)) return null;
      if (node.type === TrackedLink) return node as ReactElement<{ track?: boolean }>;
      const children = (node.props as { children?: ReactNode }).children;
      for (const child of Array.isArray(children) ? children : [children]) {
        const found = linkOf(child);
        if (found) return found;
      }
      return null;
    };
    const card = (trackSelect?: boolean) =>
      linkOf(PropertyCard({ summary: SUMMARY, position: 0, listName: "x", ...(trackSelect === undefined ? {} : { trackSelect }) }));
    expect(card()?.props.track).toBe(true);
    expect(card(false)?.props.track).toBe(false);
  });
});
