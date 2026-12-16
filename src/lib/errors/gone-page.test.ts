import { describe, expect, it } from "vitest";

import type { GoneInfo } from "@/lib/api/types-seo";
import { renderGonePage } from "@/lib/errors/gone-page";

const rented: GoneInfo = {
  code: "listing_gone",
  ref: "k7m2x9qa",
  slug: "2-bhk-apartment-for-rent-in-koramangala-bengaluru",
  status: "RENTED",
  closedAt: "2026-12-10T09:00:00Z",
  citySlug: "bengaluru",
  localityUrlSlug: "koramangala",
  listingType: "RENT",
  propertyType: "APARTMENT",
  bedrooms: 2,
};

describe("renderGonePage", () => {
  it("says the home is gone and links where to look instead", () => {
    const html = renderGonePage(rented);
    expect(html).toContain("<h1>This home is no longer available</h1>");
    expect(html).toContain("It has been rented out.");
    expect(html).toContain('href="/city/bengaluru/koramangala"');
    expect(html).toContain('href="/city/bengaluru"');
    expect(html).toContain('href="/search?city=bengaluru&amp;listingType=RENT"');
    expect(html.match(/<title>/g)).toHaveLength(1);
  });

  it("escapes whatever the API sends", () => {
    const html = renderGonePage({
      ...rented,
      slug: "</script><script>alert(1)</script>",
      citySlug: '"><img src=x onerror=alert(1)>',
      localityUrlSlug: "</script>",
    });
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("</script>");
    expect(html).not.toContain("<img");
    expect(html).not.toContain('"><');
  });

  it("links the city alone when there is no locality", () => {
    const html = renderGonePage({ ...rented, localityUrlSlug: null, status: "SOLD", listingType: "SALE" });
    expect(html).toContain("It has been sold.");
    expect(html).not.toContain("More homes in");
    expect(html).toContain("Search homes to buy");
  });

  it("loads nothing from anywhere and runs no script", () => {
    const html = renderGonePage(rented);
    expect(html).not.toMatch(/<script|src=|<link/i);
  });
});
