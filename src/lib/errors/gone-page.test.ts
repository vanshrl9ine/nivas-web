import { describe, expect, it } from "vitest";

import type { GoneInfo } from "@/lib/api/types-seo";
import { goneLinks, renderGonePage } from "@/lib/errors/gone-page";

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
    expect(html).toContain('href="/rent/2-bhk-flats-in-koramangala-bengaluru"');
    expect(html).toContain("2 BHK flats for rent in Koramangala");
    expect(html).toContain('href="/city/bengaluru/koramangala"');
    expect(html).toContain('href="/city/bengaluru"');
    expect(html).toContain('href="/search?city=bengaluru&amp;listingType=RENT"');
    expect(html.match(/<title>/g)).toHaveLength(1);
    expect(html.match(/<h1>/g)).toHaveLength(1);
  });

  it("is branded and keeps the visitor on the site", () => {
    const html = renderGonePage(rented);
    expect(html).toContain('class="brand" href="/"');
    expect(html).toContain("<span>Nivas</span>");
    expect(html).toContain('<meta name="robots" content="noindex">');
    expect(html).not.toMatch(/Promoted/i);
  });

  it("orders the links from the closest match outwards", () => {
    expect(goneLinks(rented).map((link) => link.href)).toEqual([
      "/rent/2-bhk-flats-in-koramangala-bengaluru",
      "/city/bengaluru/koramangala",
      "/city/bengaluru",
      "/search?city=bengaluru&listingType=RENT",
    ]);
  });

  it("maps each property type to its landing group", () => {
    const sale = { ...rented, listingType: "SALE" as const, status: "SOLD" as const };
    expect(goneLinks({ ...sale, propertyType: "VILLA", bedrooms: 5 })[0].href).toBe(
      "/buy/4-bhk-villas-in-koramangala-bengaluru",
    );
    expect(goneLinks({ ...sale, propertyType: "VILLA", bedrooms: 5 })[0].text).toBe(
      "4+ BHK villas for sale in Koramangala",
    );
    expect(goneLinks({ ...sale, propertyType: "PLOT", bedrooms: null })[0].href).toBe(
      "/buy/plots-in-koramangala-bengaluru",
    );
    expect(goneLinks({ ...sale, propertyType: "STUDIO", bedrooms: 1 })[0].href).toBe(
      "/buy/studio-apartments-in-koramangala-bengaluru",
    );
    expect(goneLinks({ ...rented, propertyType: "OFFICE", bedrooms: null })[0].href).toBe(
      "/rent/office-spaces-in-koramangala-bengaluru",
    );
    expect(goneLinks({ ...rented, bedrooms: 0 })[0].href).toBe(
      "/rent/flats-in-koramangala-bengaluru",
    );
  });

  it("skips a landing the grammar cannot express (plots are never rented)", () => {
    const hrefs = goneLinks({ ...rented, propertyType: "PLOT", bedrooms: null }).map((l) => l.href);
    expect(hrefs).toEqual([
      "/city/bengaluru/koramangala",
      "/city/bengaluru",
      "/search?city=bengaluru&listingType=RENT",
    ]);
  });

  it("links nothing built from a slug that is not a plain slug", () => {
    const hrefs = goneLinks({ ...rented, citySlug: "../admin", localityUrlSlug: "x" }).map(
      (l) => l.href,
    );
    expect(hrefs).toEqual(["/search?listingType=RENT"]);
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
    expect(html).not.toContain("onerror");
  });

  it("links the city alone when there is no locality", () => {
    const html = renderGonePage({
      ...rented,
      localityUrlSlug: null,
      status: "SOLD",
      listingType: "SALE",
    });
    expect(html).toContain("It has been sold.");
    expect(html).not.toContain("All homes in");
    expect(html).toContain('href="/buy/2-bhk-flats-in-bengaluru"');
    expect(html).toContain("Search homes to buy");
  });

  it("loads nothing from anywhere and runs no script", () => {
    const html = renderGonePage(rented);
    expect(html).not.toMatch(/<script|src=|<link/i);
  });
});
