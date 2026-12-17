import { describe, expect, it } from "vitest";

import type { SearchCriteria } from "@/lib/api/types";
import {
  canonicalCity,
  countActiveFilters,
  criteriaFromSearchParams,
  criteriaSummary,
  criteriaToSearchParams,
  describeSearch,
  hasActiveFilters,
  localityNameFromSlug,
  parseBound,
  placePhrase,
} from "@/lib/search-params";

/**
 * The URL is the search, so this module is the one place a bug silently changes
 * what a user is looking at. Two properties matter most: a round trip must not
 * lose or alter a filter, and a hand-edited URL must not be able to send
 * nonsense to the API.
 */

const parse = (query: string) => criteriaFromSearchParams(new URLSearchParams(query));
const serialise = (criteria: SearchCriteria) => criteriaToSearchParams(criteria).toString();

describe("parsing", () => {
  it("reads an empty query string as no constraints", () => {
    const criteria = parse("");

    expect(criteria.q).toBeUndefined();
    expect(criteria.bedrooms).toBeUndefined();
    expect(hasActiveFilters(criteria)).toBe(false);
  });

  it("reads repeated keys as arrays", () => {
    expect(parse("amenities=PARKING&amenities=LIFT").amenities).toEqual(["PARKING", "LIFT"]);
  });

  it("treats an empty value as absent rather than as an empty string", () => {
    // Otherwise `?city=` would be sent to the API as a filter matching nothing.
    expect(parse("city=").city).toBeUndefined();
  });

  it("parses numbers", () => {
    const criteria = parse("minPrice=20000&maxPrice=45000&radiusKm=2.5");

    expect(criteria.minPrice).toBe(20000);
    expect(criteria.maxPrice).toBe(45000);
    expect(criteria.radiusKm).toBe(2.5);
  });

  it("drops a non-numeric value instead of passing NaN to the API", () => {
    expect(parse("minPrice=cheap").minPrice).toBeUndefined();
    expect(parse("lat=north").lat).toBeUndefined();
  });

  it("ignores the retired verifiedOnly filter (DEC-05, DEC-31 d)", () => {
    // No listing is "verified" any more, so an old link must not filter to nothing.
    expect(parse("verifiedOnly=true").verifiedOnly).toBeUndefined();
    expect(serialise(parse("city=Pune&listingType=RENT&verifiedOnly=true"))).toBe(
      "city=Pune&listingType=RENT",
    );
  });
});

describe("rejecting tampered input", () => {
  it("drops enum values the API does not accept", () => {
    expect(parse("listingType=LEASE").listingType).toBeUndefined();
    expect(parse("sort=CHEAPEST").sort).toBeUndefined();
    expect(parse("propertyTypes=CASTLE").propertyTypes).toBeUndefined();
  });

  it("keeps the valid members of a partially invalid list", () => {
    expect(parse("amenities=PARKING&amenities=HELIPAD&amenities=GYM").amenities).toEqual([
      "PARKING",
      "GYM",
    ]);
  });

  it("rejects bedroom counts outside a plausible range", () => {
    // A crafted ?bedrooms=99999 should not become a filter.
    expect(parse("bedrooms=2&bedrooms=999&bedrooms=-1").bedrooms).toEqual([2]);
  });

  it("keeps a valid single enum", () => {
    expect(parse("listingType=RENT").listingType).toBe("RENT");
    expect(parse("sort=PRICE_ASC").sort).toBe("PRICE_ASC");
  });
});

describe("serialising", () => {
  it("omits undefined, empty and false values", () => {
    const query = serialise({
      q: undefined,
      city: "",
      verifiedOnly: false,
      listingType: "RENT",
    });

    expect(query).toBe("listingType=RENT");
  });

  it("repeats the key for array values, as Spring binds a List from", () => {
    expect(serialise({ amenities: ["PARKING", "LIFT"] })).toBe("amenities=PARKING&amenities=LIFT");
  });

  it("omits empty arrays", () => {
    expect(serialise({ amenities: [], propertyTypes: [] })).toBe("");
  });

  it("emits keys in a fixed order regardless of object key order", () => {
    // Identical searches must produce byte-identical URLs, or the same search
    // looks like two different entries in history.
    const a = serialise({ city: "Bengaluru", listingType: "RENT", bedrooms: [2] });
    const b = serialise({ bedrooms: [2], listingType: "RENT", city: "Bengaluru" });

    expect(a).toBe(b);
    expect(a).toBe("city=Bengaluru&listingType=RENT&bedrooms=2");
  });
});

describe("seller type and map area (F-19, F-37)", () => {
  it("keeps the owner filter through the URL", () => {
    expect(parse("sellerType=OWNER").sellerType).toBe("OWNER");
    expect(parse("sellerType=AGENT").sellerType).toBe("AGENT");
    expect(parse("sellerType=BUILDER").sellerType).toBeUndefined();
    expect(serialise({ city: "pune", listingType: "RENT", sellerType: "OWNER" })).toBe(
      "city=pune&listingType=RENT&sellerType=OWNER",
    );
  });

  it("keeps a valid polygon and drops a tampered one", () => {
    expect(parse("polygon=12.9,77.6;12.95,77.6;12.95,77.65").polygon).toBe(
      "12.9,77.6;12.95,77.6;12.95,77.65",
    );
    expect(parse("polygon=12.9,77.6;12.95,77.6").polygon).toBeUndefined();
    expect(parse("polygon=12.9,77.6;12.95,x;12.95,77.65").polygon).toBeUndefined();
    expect(parse("polygon=91,77.6;12.95,77.6;12.95,77.65").polygon).toBeUndefined();
    expect(parse("polygon=1,2,3;4,5;6,7").polygon).toBeUndefined();
    const tooMany = Array.from({ length: 21 }, (_, i) => `12.${i},77.${i}`).join(";");
    expect(parse(`polygon=${tooMany}`).polygon).toBeUndefined();
    const twenty = Array.from({ length: 20 }, (_, i) => `12.${i + 1}1,77.${i + 1}1`).join(";");
    expect(parse(`polygon=${encodeURIComponent(twenty)}`).polygon).toBe(twenty);
  });

  it("counts both as filters", () => {
    expect(countActiveFilters(parse("sellerType=OWNER"))).toBe(1);
  });
});

describe("round trip", () => {
  it("preserves a fully-populated search", () => {
    const original: SearchCriteria = {
      q: "2 bhk koramangala",
      city: "Bengaluru",
      listingType: "RENT",
      propertyTypes: ["APARTMENT", "VILLA"],
      minPrice: 20000,
      maxPrice: 60000,
      bedrooms: [2, 3],
      amenities: ["PARKING", "LIFT"],
      sellerType: "OWNER",
      lat: 12.9352,
      lon: 77.6245,
      radiusKm: 5,
      polygon: "12.9,77.6;12.95,77.6;12.95,77.65;12.9,77.65",
      sort: "DISTANCE",
      page: 2,
      size: 24,
    };

    expect(parse(serialise(original))).toEqual(original);
  });

  it("survives a second round trip unchanged", () => {
    const query = serialise({ city: "Pune", bedrooms: [1, 2], sort: "NEWEST" });
    expect(serialise(parse(query))).toBe(query);
  });

  it("preserves a query containing spaces and punctuation", () => {
    const query = serialise({ q: "2 bhk, sea-facing & quiet" });
    expect(parse(query).q).toBe("2 bhk, sea-facing & quiet");
  });
});

describe("active filter counting", () => {
  it("ignores paging, sorting and free text", () => {
    // These change the view, not what is being filtered for, so a "3 filters
    // applied" badge counting them would be misleading.
    const criteria = parse("page=3&size=24&sort=NEWEST&q=villa");

    expect(countActiveFilters(criteria)).toBe(0);
    expect(hasActiveFilters(criteria)).toBe(true); // q still counts as "searching"
  });

  it("counts each array member separately", () => {
    expect(countActiveFilters(parse("amenities=PARKING&amenities=LIFT&city=Pune"))).toBe(3);
  });

  it("does not count the retired verifiedOnly filter", () => {
    expect(countActiveFilters(parse("verifiedOnly=true"))).toBe(0);
    expect(countActiveFilters({ verifiedOnly: true })).toBe(0);
  });
});

describe("canonicalCity", () => {
  const cities = ["Bengaluru", "Pune"];

  it("uses the reference spelling whatever the URL's case", () => {
    expect(canonicalCity(cities, "pune")).toBe("Pune");
    expect(canonicalCity(cities, "PUNE")).toBe("Pune");
  });

  it("keeps a city the list does not know, so the filter still shows", () => {
    expect(canonicalCity(cities, "Kochi")).toBe("Kochi");
    expect(canonicalCity([], "pune")).toBe("pune");
    expect(canonicalCity(cities, undefined)).toBeUndefined();
  });
});

describe("parseBound", () => {
  it("reads digits, ignoring grouping", () => {
    expect(parseBound("45000")).toBe(45000);
    expect(parseBound("45,000")).toBe(45000);
    expect(parseBound(" 1 00 000 ")).toBe(100000);
  });

  it("treats empty or non-numeric text as no bound", () => {
    expect(parseBound("")).toBeUndefined();
    expect(parseBound("abc")).toBeUndefined();
    expect(parseBound("-5")).toBeUndefined();
    expect(parseBound("4.5")).toBeUndefined();
  });

  it("keeps zero, which is a real bound", () => {
    expect(parseBound("0")).toBe(0);
  });
});

describe("describeSearch", () => {
  const price = (value: number) => `₹${value}`;

  it("reads like a sentence", () => {
    expect(
      describeSearch(
        { bedrooms: [2], listingType: "RENT", city: "Bengaluru", maxPrice: 45000 },
        price,
      ),
    ).toBe("2 BHK to rent in Bengaluru under ₹45000");
  });

  it("names studios, ranges and property types", () => {
    expect(describeSearch({ bedrooms: [0, 1] }, price)).toBe("Studio or 1 BHK");
    expect(describeSearch({ bedrooms: [4, 3] }, price)).toBe("3 or 4+ BHK");
    expect(describeSearch({ bedrooms: [0] }, price)).toBe("Studio");
    expect(describeSearch({ propertyTypes: ["VILLA"], listingType: "SALE" }, price)).toBe(
      "Villas for sale",
    );
    expect(describeSearch({ minPrice: 1, maxPrice: 2, city: "pune" }, price)).toBe(
      "Homes in Pune ₹1–₹2",
    );
  });

  it("falls back to Homes", () => {
    expect(describeSearch({}, price)).toBe("Homes");
  });

  it("names the locality before the city (PM-SEEKER-06)", () => {
    const criteria: SearchCriteria = {
      city: "Bengaluru",
      localitySlugs: ["bengaluru-koramangala"],
      listingType: "RENT",
      propertyTypes: ["APARTMENT", "PENTHOUSE", "STUDIO"],
      bedrooms: [2],
    };
    expect(describeSearch(criteria, price)).toBe("2 BHK to rent in Koramangala, Bengaluru");
    expect(criteriaSummary(criteria, price)).toBe("to rent · 2 BHK · Koramangala, Bengaluru");
    // The same search, read back from the URL the landing page's sort link builds.
    const fromUrl = criteriaFromSearchParams(
      new URLSearchParams(
        "city=Bengaluru&localitySlugs=bengaluru-koramangala&listingType=RENT&propertyTypes=APARTMENT&propertyTypes=PENTHOUSE&propertyTypes=STUDIO&bedrooms=2&sort=PRICE_ASC",
      ),
    );
    expect(describeSearch(fromUrl, price)).toBe("2 BHK to rent in Koramangala, Bengaluru");
  });

  it("names two localities, counts more, and reads a slug without its city", () => {
    expect(localityNameFromSlug("bengaluru-hsr-layout", "Bengaluru")).toBe("Hsr Layout");
    expect(localityNameFromSlug("navi-mumbai-vashi", "Navi Mumbai")).toBe("Vashi");
    expect(localityNameFromSlug("koramangala")).toBe("Koramangala");
    const two = {
      city: "Bengaluru",
      localitySlugs: ["bengaluru-koramangala", "bengaluru-indiranagar"],
    };
    expect(placePhrase(two)).toBe("Koramangala or Indiranagar, Bengaluru");
    expect(
      placePhrase({ ...two, localitySlugs: [...two.localitySlugs, "bengaluru-hsr-layout"] }),
    ).toBe("Koramangala and 2 more localities, Bengaluru");
    expect(
      placePhrase({ city: "Bengaluru", localitySlugs: ["bengaluru-hsr-layout"] }, (slug) =>
        slug === "bengaluru-hsr-layout" ? "HSR Layout" : undefined,
      ),
    ).toBe("HSR Layout, Bengaluru");
    expect(placePhrase({ city: "pune" })).toBe("Pune");
    expect(placePhrase({})).toBeUndefined();
    expect(criteriaSummary({}, price)).toBe("no filters");
  });
});
