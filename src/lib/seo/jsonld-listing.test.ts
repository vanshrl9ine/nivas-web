import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SeoListingDetail } from "@/lib/api/types-seo";

import { breadcrumbs, graph, itemList, listingGraph, organization, priceString, serializeJsonLd, webSite } from "./jsonld";
import { validateJsonLd } from "./__schemas__/validate";

const SITE = "https://www.nivas.in";
const PATH = "/properties/2-bhk-apartment-for-rent-in-koramangala-bengaluru-b1r2k0a1";

function listing(over: Partial<SeoListingDetail> = {}): SeoListingDetail {
  return {
    id: "926c77aa-7754-498b-aecb-9ae8eff2045c",
    ref: "b1r2k0a1",
    slug: "2-bhk-apartment-for-rent-in-koramangala-bengaluru",
    status: "ACTIVE",
    listingType: "RENT",
    propertyType: "APARTMENT",
    title: "Call 9876543210 or mail owner@example.com </script><script>alert(1)</script>",
    description: "Owner: Ravi Kumar, 98765 43210, 12 Main Road",
    price: 63500,
    pricePerSqft: null,
    maintenanceMonthly: 2500,
    securityDeposit: 200000,
    priceNegotiable: false,
    availableFrom: "2027-01-01",
    bedrooms: 2,
    bathrooms: 2,
    balconies: 1,
    furnishing: "SEMI_FURNISHED",
    carpetAreaSqft: 1100,
    builtUpAreaSqft: 1250,
    floorNumber: 3,
    totalFloors: 8,
    ageYears: 4,
    facing: null,
    possessionStatus: null,
    tenantPreference: null,
    reraId: "PRM/KA/RERA/1251/309/PR/171014/000123",
    city: { slug: "bengaluru", name: "Bengaluru", state: "Karnataka" },
    locality: { slug: "bengaluru-koramangala", urlSlug: "koramangala", name: "Koramangala" },
    addressVisibility: "PUBLIC",
    addressLine: "12 Main Road, 5th Block",
    pincode: "560034",
    latitude: 12.935,
    longitude: 77.625,
    amenities: ["LIFT", "PARKING"],
    images: [
      { url: "https://media.nivas.in/b1/2.jpg", caption: null, width: 1200, height: 800, position: 2 },
      { url: "https://media.nivas.in/b1/1.jpg", caption: null, width: 1200, height: 800, position: 1 },
    ],
    seller: {
      displayName: "Ravi K.",
      type: "AGENT",
      phoneVerified: true,
      agencyName: "Ravi Realty",
      reraNumber: "PRM/KA/RERA/1251/446/AG/180601/001234",
      reraState: "Karnataka",
    },
    contactPreference: "PHONE_AND_CHAT",
    publishedAt: "2026-12-01T10:00:00Z",
    updatedAt: "2026-12-10T10:00:00Z",
    expiresAt: null,
    ...over,
  } as SeoListingDetail;
}

const CRUMBS = [
  { name: "Home", path: "/" },
  { name: "Bengaluru", path: "/city/bengaluru" },
  { name: "Koramangala", path: "/city/bengaluru/koramangala" },
  { name: "2 BHK Apartment for Rent in Koramangala, Bengaluru" },
];

const PHONE = /(\+91[\s-]?)?[6-9]\d{9}/;
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.]+/;

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_SITE_URL", SITE));
afterEach(() => vi.unstubAllEnvs());

/** Every URL-valued string in the graph, except image URLs (they live on the media host). */
function urls(value: unknown, key = ""): string[] {
  if (typeof value === "string") return /^(url|item|@id)$/.test(key) ? [value] : [];
  if (Array.isArray(value)) return value.flatMap((item) => urls(item, key === "image" ? "" : key));
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([k, v]) => (k === "image" ? [] : urls(v, k)));
  }
  return [];
}

describe("listingGraph", () => {
  it("builds RealEstateListing, Product with Offer and BreadcrumbList, valid against the schemas", () => {
    const data = graph(listingGraph(listing(), PATH, CRUMBS));
    expect(validateJsonLd(data)).toEqual([]);
    const types = data["@graph"].map((node) => node["@type"]);
    expect(types).toEqual(["RealEstateListing", ["Product", "Apartment"], "BreadcrumbList"]);
    expect(data["@graph"].filter((node) => node["@type"] === "RealEstateListing")).toHaveLength(1);
  });

  it("puts every URL on the site, absolute", () => {
    const all = urls(graph(listingGraph(listing(), PATH, CRUMBS)));
    expect(all.length).toBeGreaterThan(3);
    for (const url of all) expect(url.startsWith(`${SITE}/`)).toBe(true);
  });

  it("prices in INR as a plain decimal, monthly for rent and without a unit for sale", () => {
    const [, rent] = listingGraph(listing(), PATH);
    const offer = rent.offers as Record<string, unknown>;
    expect(offer).toMatchObject({ price: "63500", priceCurrency: "INR", businessFunction: "http://purl.org/goodrelations/v1#LeaseOut" });
    expect(offer.priceSpecification).toMatchObject({ unitCode: "MON", priceCurrency: "INR" });

    const [, sale] = listingGraph(listing({ listingType: "SALE", price: 15400000 }), PATH);
    const saleOffer = sale.offers as Record<string, unknown>;
    expect(saleOffer).toMatchObject({ price: "15400000", businessFunction: "http://purl.org/goodrelations/v1#Sell" });
    expect(saleOffer).not.toHaveProperty("priceSpecification");
    expect(priceString(9500000.5)).toBe("9500000.5");
    expect(priceString(1234.567)).toBe("1234.57");
    expect(priceString(1e9)).toMatch(/^\d+(\.\d{1,2})?$/);
  });

  it("leaves out the seller, street address, free text and agent RERA number (T-23)", () => {
    const text = serializeJsonLd(graph(listingGraph(listing(), PATH, CRUMBS)));
    expect(text).not.toMatch(PHONE);
    expect(text).not.toMatch(EMAIL);
    for (const secret of ["Ravi", "Main Road", "AG/180601", "seller", "streetAddress", "alert(1)"]) {
      expect(text).not.toContain(secret);
    }
    expect(text).toContain("PRM/KA/RERA/1251/309/PR/171014/000123");
    expect(text).not.toContain("<");
  });

  it("drops a RERA id that is not a registration number (W2-GATE-2)", () => {
    for (const reraId of ["Call 98765 43210 x@y.in", "PRM/KA/RERA 9876543210", "rera(at)gmail.com"]) {
      const text = JSON.stringify(graph(listingGraph(listing({ reraId }), PATH)));
      expect(text).not.toContain('"propertyID":"RERA"');
      expect(text).not.toContain(reraId);
      expect(text).not.toMatch(/gmail|x@y/);
    }
  });

  it("maps property types and rounds geo to at most 3 decimals", () => {
    const [, villa] = listingGraph(listing({ propertyType: "VILLA", latitude: 12.93512, longitude: 77.6251 }), PATH);
    expect(villa["@type"]).toEqual(["Product", "House"]);
    expect(villa.geo).toEqual({ "@type": "GeoCoordinates", latitude: 12.935, longitude: 77.625 });
    const [, coarse] = listingGraph(listing({ latitude: 12.94, longitude: 77.62 }), PATH);
    expect(coarse.geo).toMatchObject({ latitude: 12.94, longitude: 77.62 });
    expect(listingGraph(listing({ propertyType: "INDEPENDENT_HOUSE" }), PATH)[1]["@type"]).toEqual([
      "Product",
      "SingleFamilyResidence",
    ]);
    expect(listingGraph(listing({ propertyType: "PLOT", bedrooms: null }), PATH)[1]["@type"]).toEqual(["Product", "Place"]);
  });

  it("keeps a private address to locality and a 2-decimal pin (F-27, FE1-17)", () => {
    const [, home] = listingGraph(
      listing({ addressVisibility: "PRIVATE", addressLine: "Flat 4B, 12 Main Road", latitude: 12.93512, longitude: 77.62519 }),
      PATH,
    );
    expect(home.geo).toEqual({ "@type": "GeoCoordinates", latitude: 12.94, longitude: 77.63 });
    const text = JSON.stringify(home);
    expect(text).not.toMatch(/Main Road|streetAddress|\d+\.\d{3,}/);
    expect(home.address).toMatchObject({ addressLocality: "Koramangala", addressRegion: "Karnataka" });
  });

  it("orders images by position and keeps at most six", () => {
    const many = Array.from({ length: 9 }, (_, i) => ({
      url: `https://media.nivas.in/x/${i}.jpg`,
      caption: null,
      width: null,
      height: null,
      position: 9 - i,
    }));
    const [, home] = listingGraph(listing({ images: many }), PATH);
    expect(home.image).toHaveLength(6);
    expect((home.image as string[])[0]).toBe("https://media.nivas.in/x/8.jpg");
  });
});

describe("page graphs validate", () => {
  it("home, list pages", () => {
    expect(validateJsonLd(graph(organization(), webSite()))).toEqual([]);
    expect(
      validateJsonLd(
        graph(
          breadcrumbs([{ name: "Home", path: "/" }, { name: "Bengaluru" }]),
          itemList([PATH, "/properties/1-bhk-apartment-for-rent-in-hebbal-bengaluru-b1h3bb1a"]),
        ),
      ),
    ).toEqual([]);
  });

  it("flags a broken node", () => {
    const bad = { "@type": ["Product", "Apartment"], "@id": `${SITE}/x#home`, name: "x", offers: { "@type": "Offer", url: `${SITE}/x`, price: "63,500", priceCurrency: "USD", availability: "https://schema.org/InStock" } };
    expect(validateJsonLd(bad).length).toBeGreaterThanOrEqual(2);
  });
});
