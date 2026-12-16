import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ListingCardTile } from "@/components/listing-card-tile";
import type { ListingCard } from "@/lib/api/types";
import { compareShortName } from "@/lib/compare";

import { generatedHeadline } from "./listing-headline";

const LEAKY_TITLE = "Call 98765 43210 or priya.leak@example.com for this flat";

const card: ListingCard = {
  id: "926c77aa-7754-498b-aecb-9ae8eff2045c",
  status: "ACTIVE",
  available: true,
  title: LEAKY_TITLE,
  listingType: "RENT",
  propertyType: "APARTMENT",
  price: 45000,
  pricePerSqft: null,
  bedrooms: 2,
  bathrooms: 2,
  areaSqft: 1100,
  furnishing: "SEMI_FURNISHED",
  localityName: "Koramangala",
  city: "bengaluru",
  latitude: null,
  longitude: null,
  verified: null,
  possessionStatus: null,
  priceDropPercent: null,
  imageCount: 3,
  coverImageUrl: "http://localhost:9102/__img/b1r2k0a1/1.jpg",
  viewCount: null,
  publishedAt: null,
};

describe("generatedHeadline", () => {
  it("is built from fields, never the seller's title", () => {
    expect(generatedHeadline(card)).toBe("2 BHK Apartment for Rent in Koramangala, Bengaluru");
  });

  it("falls back to the city alone, then to India, then to 'Home'", () => {
    expect(generatedHeadline({ ...card, localityName: null })).toBe(
      "2 BHK Apartment for Rent in Bengaluru",
    );
    expect(generatedHeadline({ ...card, localityName: " ", city: null })).toBe(
      "2 BHK Apartment for Rent in India",
    );
    expect(generatedHeadline({ ...card, propertyType: null })).toBe("Home");
    expect(generatedHeadline({ ...card, listingType: null })).toBe("Home");
  });
});

describe("ListingCardTile (W2-GATE-5)", () => {
  it("renders the generated headline as heading and alt text, not the title", () => {
    const markup = renderToStaticMarkup(createElement(ListingCardTile, { listing: card }));
    expect(markup).toContain("2 BHK Apartment for Rent in Koramangala, Bengaluru</h3>");
    expect(markup).toContain('alt="2 BHK Apartment for Rent in Koramangala, Bengaluru"');
    expect(markup).not.toMatch(/98765|43210|leak@example|Call /);
  });

  it("keeps the 'not available' state for a listing with no snapshot", () => {
    const markup = renderToStaticMarkup(
      createElement(ListingCardTile, {
        listing: { ...card, title: null, listingType: null, propertyType: null, available: false },
      }),
    );
    expect(markup).not.toContain("<h3");
    expect(markup).toContain('alt=""');
  });
});

describe("compareShortName (W2-GATE-4)", () => {
  it("names a home by bedrooms and locality", () => {
    expect(compareShortName(card)).toBe("2 BHK · Koramangala");
  });

  it("falls back to the generated headline, never the title", () => {
    const thin = { ...card, bedrooms: null, localityName: null };
    expect(compareShortName(thin)).toBe("Apartment for Rent in Bengaluru");
    expect(compareShortName(thin)).not.toContain("98765");
  });
});
