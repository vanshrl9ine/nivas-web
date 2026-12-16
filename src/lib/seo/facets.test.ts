import { describe, expect, it } from "vitest";

import {
  bhkFor,
  facetPurpose,
  facetSubject,
  formatFacet,
  groupsForPropertyType,
  landingSearchCriteria,
  parseFacet,
  splitPlace,
  alternativeSplits,
  type LandingSection,
} from "./facets";

const CITIES = ["bengaluru", "chennai", "delhi", "gurugram", "hyderabad", "mumbai", "navi-mumbai", "pune"];

function parse(path: string) {
  const [, section, facet] = path.split("/");
  return parseFacet(section as LandingSection, facet, CITIES);
}

describe("parseFacet: accepted (DEC-10 as amended by DEC-14)", () => {
  it.each([
    "/rent/2-bhk-flats-in-bengaluru",
    "/rent/2-bhk-flats-in-koramangala-bengaluru",
    "/buy/villas-in-pune",
    "/rent/flats-in-bengaluru",
    "/buy/plots-in-pune",
    "/rent/studio-apartments-in-mumbai",
    "/buy/4-bhk-independent-houses-in-hyderabad",
    "/rent/1-bhk-properties-in-delhi",
    "/rent/flats-in-bengaluru-by-owner",
    "/rent/2-bhk-flats-in-koramangala-bengaluru-by-owner",
    "/buy/office-spaces-in-pune",
    "/rent/shops-in-mumbai",
  ])("%s", (path) => {
    const parsed = parse(path);
    expect(parsed).not.toBeNull();
    // format is the exact inverse
    const [, section, facet] = path.split("/");
    expect(formatFacet(parsed!)).toBe(facet);
    expect(parsed!.listingType).toBe(section === "rent" ? "RENT" : "SALE");
  });

  it("reads every part", () => {
    expect(parse("/rent/2-bhk-flats-in-koramangala-bengaluru-by-owner")).toEqual({
      listingType: "RENT",
      group: "flats",
      bedrooms: 2,
      citySlug: "bengaluru",
      localityUrlSlug: "koramangala",
      byOwner: true,
      knownCity: true,
    });
    expect(parse("/buy/office-spaces-in-pune")).toMatchObject({
      listingType: "SALE",
      group: "office-spaces",
      bedrooms: null,
      citySlug: "pune",
      localityUrlSlug: null,
      byOwner: false,
    });
  });

  it("matches the longest city suffix, then leaves the rest to /places/resolve", () => {
    expect(parse("/rent/flats-in-vashi-navi-mumbai")).toMatchObject({
      citySlug: "navi-mumbai",
      localityUrlSlug: "vashi",
    });
    expect(parse("/rent/flats-in-navi-mumbai")).toMatchObject({ citySlug: "navi-mumbai", localityUrlSlug: null });
    expect(parse("/rent/flats-in-bandra-west-mumbai")).toMatchObject({
      citySlug: "mumbai",
      localityUrlSlug: "bandra-west",
    });
    // An alias or unknown city is a city candidate: resolve answers MOVED (308) or 404.
    expect(parse("/rent/flats-in-bangalore")).toMatchObject({
      citySlug: "bangalore",
      localityUrlSlug: null,
      knownCity: false,
    });
  });
});

describe("parseFacet: rejected (404 without an API call)", () => {
  it.each([
    "/rent/plots-in-pune",
    "/rent/2-bhk-plots-in-pune",
    "/buy/2-bhk-plots-in-pune",
    "/rent/6-bhk-flats-in-pune",
    "/rent/5-bhk-flats-in-pune",
    "/rent/0-bhk-flats-in-pune",
    "/rent/02-bhk-flats-in-pune",
    "/rent/2-bhk-shops-in-pune",
    "/rent/shops-in-pune-by-owner",
    "/buy/office-spaces-in-pune-by-owner",
    "/rent/2-bhk-studio-apartments-in-pune",
    "/rent/houses-in-pune",
    "/rent/flats-in-",
    "/rent/flats-pune",
    "/rent/2-BHK-flats-in-pune",
    "/rent/flats-in-pune--x",
    "/rent/flats-in-pune_x",
    "/rent/",
  ])("%s", (path) => {
    expect(parse(path)).toBeNull();
  });
});

describe("splitPlace", () => {
  it("never takes a whole city as a locality", () => {
    expect(splitPlace("pune", CITIES)).toEqual({ citySlug: "pune", localityUrlSlug: null, knownCity: true });
    expect(splitPlace("x-pune", CITIES)).toEqual({ citySlug: "pune", localityUrlSlug: "x", knownCity: true });
  });
});

describe("landingSearchCriteria", () => {
  it("maps a landing to the organic search", () => {
    const parsed = parse("/rent/2-bhk-flats-in-koramangala-bengaluru-by-owner")!;
    expect(landingSearchCriteria(parsed, { citySlug: "bengaluru", localitySlug: "bengaluru-koramangala" })).toEqual({
      city: "bengaluru",
      localitySlugs: ["bengaluru-koramangala"],
      listingType: "RENT",
      propertyTypes: ["APARTMENT", "PENTHOUSE", "STUDIO"],
      bedrooms: [2],
      sellerType: "OWNER",
    });
  });

  it("treats 4 BHK as 4 or more and leaves out what the landing doesn't say", () => {
    const parsed = parse("/buy/4-bhk-villas-in-pune")!;
    const criteria = landingSearchCriteria(parsed, { citySlug: "pune" });
    expect(criteria.bedrooms).toEqual([4, 5, 6, 7, 8, 9, 10]);
    expect(criteria).not.toHaveProperty("localitySlugs");
    expect(criteria).not.toHaveProperty("sellerType");
    expect(landingSearchCriteria(parse("/buy/office-spaces-in-pune")!, { citySlug: "pune" }).propertyTypes).toEqual([
      "OFFICE",
    ]);
  });
});

describe("groups and words", () => {
  it("lists the landings a listing appears on", () => {
    expect(groupsForPropertyType("APARTMENT", "RENT")).toEqual(["flats", "properties"]);
    expect(groupsForPropertyType("STUDIO", "SALE")).toEqual(["flats", "studio-apartments", "properties"]);
    expect(groupsForPropertyType("PLOT", "RENT")).toEqual(["properties"]);
    expect(groupsForPropertyType("PLOT", "SALE")).toEqual(["plots", "properties"]);
    expect(groupsForPropertyType("OFFICE", "RENT")).toEqual(["office-spaces"]);
  });

  it("buckets bedrooms into landing BHKs", () => {
    expect([null, 0, 1, 3, 4, 7].map((n) => bhkFor(n))).toEqual([null, null, 1, 3, 4, 4]);
  });

  it("names the subject and purpose", () => {
    expect(facetSubject({ group: "flats", bedrooms: 2 })).toBe("2 BHK Flats");
    expect(facetSubject({ group: "villas", bedrooms: 4 })).toBe("4+ BHK Villas");
    expect(facetSubject({ group: "office-spaces" })).toBe("Office Spaces");
    expect(facetPurpose("RENT")).toBe("for Rent");
    expect(facetPurpose("SALE")).toBe("for Sale");
  });
});

describe("alternativeSplits (W1-FE1-6)", () => {
  it("reads an unknown city token as locality plus a city alias, longest city first", () => {
    expect(alternativeSplits({ citySlug: "koramangala-bangalore", localityUrlSlug: null })).toEqual([
      { citySlug: "bangalore", localityUrlSlug: "koramangala" },
    ]);
  });

  it("tries a multi-word alias when the last word was taken for the city", () => {
    expect(alternativeSplits({ citySlug: "delhi", localityUrlSlug: "saket-new" })).toEqual([
      { citySlug: "new-delhi", localityUrlSlug: "saket" },
    ]);
  });

  it("caps the city part at three words and never repeats the first reading", () => {
    const splits = alternativeSplits({ citySlug: "pune", localityUrlSlug: "a-b-c-d" });
    expect(splits).toEqual([
      { citySlug: "c-d-pune", localityUrlSlug: "a-b" },
      { citySlug: "d-pune", localityUrlSlug: "a-b-c" },
    ]);
    expect(alternativeSplits({ citySlug: "pune", localityUrlSlug: null })).toEqual([]);
  });
});
