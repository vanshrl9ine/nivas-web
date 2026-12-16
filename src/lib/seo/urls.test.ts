import { afterEach, describe, expect, it, vi } from "vitest";

import {
  absoluteUrl,
  canonicalPath,
  canonicalUrl,
  cityPath,
  landingPath,
  listingPath,
  localityPath,
  organicListingPaths,
  parseListingSegment,
  searchPathFor,
  siteUrl,
} from "./urls";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("site URL", () => {
  it("defaults to the placeholder domain (DEC-03)", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    expect(siteUrl()).toBe("https://nivas.example");
  });

  it("uses NEXT_PUBLIC_SITE_URL without a trailing slash", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://www.nivas.in/");
    expect(absoluteUrl("/city/pune")).toBe("https://www.nivas.in/city/pune");
    expect(absoluteUrl("city/pune")).toBe("https://www.nivas.in/city/pune");
  });
});

describe("listingPath", () => {
  it("builds the slugged canonical path", () => {
    expect(
      listingPath({ id: "x", ref: "k7m2x9qa", slug: "2-bhk-apartment-for-rent-in-koramangala-bengaluru" }),
    ).toBe("/properties/2-bhk-apartment-for-rent-in-koramangala-bengaluru-k7m2x9qa");
  });

  it("falls back to the bare ref, then the id (the proxy 301s both)", () => {
    expect(listingPath({ ref: "k7m2x9qa", slug: null })).toBe("/properties/k7m2x9qa");
    expect(listingPath({ id: "19574e64-c30e-413e-8464-0b9e785fc5af" })).toBe(
      "/properties/19574e64-c30e-413e-8464-0b9e785fc5af",
    );
  });

  it("refuses a listing with neither", () => {
    expect(() => listingPath({})).toThrow();
  });
});

describe("place and landing paths", () => {
  it("lowercases city and locality paths", () => {
    expect(cityPath("Bengaluru")).toBe("/city/bengaluru");
    expect(localityPath("bengaluru", "Koramangala")).toBe("/city/bengaluru/koramangala");
  });

  it("formats landings from the facet grammar", () => {
    expect(landingPath({ listingType: "RENT", group: "flats", bedrooms: 2, citySlug: "bengaluru" })).toBe(
      "/rent/2-bhk-flats-in-bengaluru",
    );
    expect(
      landingPath({
        listingType: "RENT",
        group: "flats",
        citySlug: "bengaluru",
        localityUrlSlug: "koramangala",
        byOwner: true,
      }),
    ).toBe("/rent/flats-in-koramangala-bengaluru-by-owner");
    expect(landingPath({ listingType: "SALE", group: "office-spaces", citySlug: "pune" })).toBe(
      "/buy/office-spaces-in-pune",
    );
  });

  it("returns null for criteria the grammar can't express", () => {
    expect(landingPath({ listingType: "RENT", group: "plots", citySlug: "pune" })).toBeNull();
    expect(landingPath({ listingType: "SALE", group: "plots", bedrooms: 2, citySlug: "pune" })).toBeNull();
    expect(landingPath({ listingType: "RENT", group: "shops", citySlug: "pune", byOwner: true })).toBeNull();
    expect(landingPath({ listingType: "RENT", group: "shops", bedrooms: 2, citySlug: "pune" })).toBeNull();
  });

  it("builds a search path from criteria", () => {
    expect(searchPathFor({})).toBe("/search");
    expect(searchPathFor({ city: "Pune", listingType: "RENT", bedrooms: [2, 3] })).toBe(
      "/search?city=Pune&listingType=RENT&bedrooms=2&bedrooms=3",
    );
  });
});

describe("slug validation (wave-0 review S-4)", () => {
  it("never builds a landing from a city name or a non-slug", () => {
    expect(landingPath({ listingType: "RENT", group: "flats", citySlug: "New Delhi" })).toBeNull();
    expect(landingPath({ listingType: "RENT", group: "flats", citySlug: "../x" })).toBeNull();
    expect(landingPath({ listingType: "RENT", group: "flats", citySlug: "pune", localityUrlSlug: "a b" })).toBeNull();
    expect(landingPath({ listingType: "RENT", group: "flats", citySlug: "" })).toBeNull();
  });

  it("throws on non-slug hub paths, and lowercases slugs", () => {
    expect(cityPath("Mumbai")).toBe("/city/mumbai");
    expect(() => cityPath("New Delhi")).toThrow(/slug/);
    expect(() => cityPath("../x")).toThrow(/slug/);
    expect(() => localityPath("pune", "a/b")).toThrow(/slug/);
  });

  it("falls back to the bare ref when a slug is malformed, and ignores a malformed ref", () => {
    expect(listingPath({ ref: "k7m2x9qa", slug: "Bad Slug" })).toBe("/properties/k7m2x9qa");
    expect(listingPath({ ref: "K7M2X9QA", id: "19574e64-c30e-413e-8464-0b9e785fc5af" })).toBe(
      "/properties/19574e64-c30e-413e-8464-0b9e785fc5af",
    );
    expect(() => listingPath({ ref: "../x", id: "x" })).toThrow();
  });
});

describe("parseListingSegment", () => {
  it("reads slug and ref", () => {
    expect(parseListingSegment("2-bhk-apartment-for-rent-in-koramangala-bengaluru-k7m2x9qa")).toEqual({
      kind: "slugged",
      slug: "2-bhk-apartment-for-rent-in-koramangala-bengaluru",
      ref: "k7m2x9qa",
    });
  });

  it("reads a bare ref and a legacy UUID", () => {
    expect(parseListingSegment("k7m2x9qa")).toEqual({ kind: "bare-ref", ref: "k7m2x9qa" });
    expect(parseListingSegment("19574E64-C30E-413E-8464-0B9E785FC5AF")).toEqual({
      kind: "legacy-id",
      id: "19574e64-c30e-413e-8464-0b9e785fc5af",
    });
  });

  it("rejects refs outside Crockford base32 and anything else", () => {
    expect(parseListingSegment("2-bhk-flat-k7m2x9qi")).toBeNull();
    expect(parseListingSegment("2-bhk-flat-k7m2x9q")).toBeNull();
    expect(parseListingSegment("not-a-listing")).toBeNull();
    expect(parseListingSegment("")).toBeNull();
  });
});

describe("canonicalPath", () => {
  it("lowercases, drops the trailing slash and every query", () => {
    expect(canonicalPath("/Rent/Flats-In-Bengaluru/?utm_source=x&sort=price")).toBe(
      "/rent/flats-in-bengaluru",
    );
    expect(canonicalPath("/")).toBe("/");
  });

  it("keeps page 2 and later only", () => {
    expect(canonicalPath("/rent/flats-in-bengaluru", 1)).toBe("/rent/flats-in-bengaluru");
    expect(canonicalPath("/rent/flats-in-bengaluru", 2)).toBe("/rent/flats-in-bengaluru?page=2");
  });
});

describe("organicListingPaths", () => {
  it("keeps cards with a usable ref or id and skips the rest", () => {
    expect(
      organicListingPaths([
        { ref: "k7m2x9qa", slug: "2-bhk-flat", id: "x" },
        { ref: null, slug: null, id: "not-a-uuid" },
      ] as never),
    ).toEqual(["/properties/2-bhk-flat-k7m2x9qa"]);
  });
});

describe("canonicalUrl", () => {
  it("writes the root as the bare origin, like Next's canonical link", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://www.nivas.in/");
    expect(canonicalUrl("/")).toBe("https://www.nivas.in");
    expect(canonicalUrl("/city/pune")).toBe("https://www.nivas.in/city/pune");
  });
});
