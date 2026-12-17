import { describe, expect, it } from "vitest";

import type { LandingCriteria } from "./facets";
import {
  bhkSiblings,
  hasFilterParams,
  landingDescription,
  landingIntro,
  landingPageCount,
  landingTitle,
  localityHubDescription,
  localityHubIntro,
  localityHubTitle,
  parsePageParam,
  placeLabel,
  purposeSwitch,
} from "./landing";
import { landingPath } from "./urls";

const TWO_BHK: LandingCriteria = { listingType: "RENT", group: "flats", bedrooms: 2, citySlug: "bengaluru" };

describe("page parameter", () => {
  it("accepts 1 to 20 written plainly and nothing else", () => {
    expect(parsePageParam(undefined)).toBe(1);
    expect(parsePageParam("1")).toBe(1);
    expect(parsePageParam("2")).toBe(2);
    expect(parsePageParam("20")).toBe(20);
    for (const bad of ["21", "0", "01", "-1", "2.0", "abc", "", " 2", "1e1", "9999"]) {
      expect(parsePageParam(bad)).toBeNull();
    }
    expect(parsePageParam(["2"])).toBe(2);
    expect(parsePageParam(["2", "3"])).toBeNull();
  });

  it("caps the page count at 20", () => {
    expect(landingPageCount(0)).toBe(1);
    expect(landingPageCount(20)).toBe(1);
    expect(landingPageCount(21)).toBe(2);
    expect(landingPageCount(100_000)).toBe(20);
  });
});

describe("filter parameters", () => {
  it("treats sort and filters as filters, but not page or attribution", () => {
    expect(hasFilterParams({})).toBe(false);
    expect(hasFilterParams({ page: "2", utm_source: "x", gclid: "y" })).toBe(false);
    expect(hasFilterParams({ sort: "price" })).toBe(true);
    expect(hasFilterParams({ furnishing: ["FURNISHED"] })).toBe(true);
  });
});

describe("landing words", () => {
  it("titles per §3.2 with a page suffix from page 2", () => {
    expect(landingTitle(TWO_BHK, placeLabel("Bengaluru", "Koramangala"))).toBe(
      "2 BHK Flats for Rent in Koramangala, Bengaluru",
    );
    expect(landingTitle(TWO_BHK, "Bengaluru", 2)).toBe("2 BHK Flats for Rent in Bengaluru – Page 2");
    expect(landingTitle({ ...TWO_BHK, group: "properties", bedrooms: null, listingType: "SALE" }, "Pune")).toBe(
      "Properties for Sale in Pune",
    );
    expect(landingTitle({ ...TWO_BHK, byOwner: true }, "Pune")).toBe("2 BHK Flats for Rent in Pune by Owner");
  });

  it("describes from counts and the organic minimum price, within 155 characters", () => {
    expect(landingDescription(TWO_BHK, "Bengaluru", 12, 21000)).toBe(
      "12 2 BHK flats for rent in Bengaluru from ₹21,000/month. Listings from owners and agents.",
    );
    expect(landingDescription({ ...TWO_BHK, listingType: "SALE" }, "Pune", 3, 9_500_000)).toContain("from ₹95 Lakh");
    expect(landingDescription(TWO_BHK, "Pune", 0, null)).toMatch(/^No 2 BHK flats for rent in Pune right now\./);
    const long = landingDescription(TWO_BHK, "A very long locality name indeed, Thiruvananthapuram", 123456, 21000);
    expect(long.length).toBeLessThanOrEqual(155);
  });

  it("follows the DEC-77 template: page suffix, single listing and by-owner sellers", () => {
    expect(landingDescription(TWO_BHK, "Bengaluru", 75, 21000, 2, 4)).toBe(
      "75 2 BHK flats for rent in Bengaluru from ₹21,000/month. Listings from owners and agents. Page 2 of 4.",
    );
    expect(landingDescription(TWO_BHK, "Bengaluru", 75, 21000, 1, 4)).not.toContain("Page");
    expect(landingDescription(TWO_BHK, "Koramangala, Bengaluru", 1, 30000)).toBe(
      "1 listing of 2 BHK flats for rent in Koramangala, Bengaluru from ₹30,000/month. Listings from owners and agents.",
    );
    expect(landingDescription({ ...TWO_BHK, byOwner: true }, "Pune", 4, null)).toBe(
      "4 2 BHK flats for rent in Pune. Listings from owners, no brokerage.",
    );
    expect(landingDescription({ ...TWO_BHK, listingType: "SALE" }, "Pune", 1_234, 9_500_000)).toBe(
      "1,234 2 BHK flats for sale in Pune from ₹95 Lakh. Listings from owners and agents.",
    );
  });

  it("trims to 155 characters by dropping whole parts in DEC-77 order, never the page suffix", () => {
    // 1. The sellers sentence goes first, whole.
    const place = "Whitefield Main Road Extension Layout Phase Two Near Hope Farm Junction, Bengaluru";
    const full = `12,345 2 BHK flats for rent in ${place} from ₹21,000/month. Listings from owners and agents.`;
    expect(full.length).toBeGreaterThan(155);
    expect(landingDescription(TWO_BHK, place, 12345, 21000)).toBe(
      `12,345 2 BHK flats for rent in ${place} from ₹21,000/month.`,
    );
    // ... and with the page suffix kept.
    const paged = landingDescription(TWO_BHK, place, 12345, 21000, 3, 412);
    expect(paged).toBe(`12,345 2 BHK flats for rent in ${place} from ₹21,000/month. Page 3 of 412.`);
    expect(paged.length).toBeLessThanOrEqual(155);
    expect(paged).not.toContain("Listings from");

    // 2. Then the price clause.
    const longer = "Whitefield Main Road Extension Layout Phase Two Near Hope Farm Junction Outer Ring Road, Bengaluru";
    expect(`12,345 2 BHK flats for rent in ${longer} from ₹21,000/month. Page 3 of 412.`.length).toBeGreaterThan(155);
    const noPrice = landingDescription(TWO_BHK, longer, 12345, 21000, 3, 412);
    expect(noPrice).toBe(`12,345 2 BHK flats for rent in ${longer}. Page 3 of 412.`);
    expect(noPrice.length).toBeLessThanOrEqual(155);

    // 3. Only then is the first sentence word-clipped, and the suffix survives.
    const huge = `${"Very Long Locality Name ".repeat(8).trim()}, Thiruvananthapuram`;
    const clipped = landingDescription(TWO_BHK, huge, 12345, 21000, 3, 412);
    expect(clipped.length).toBeLessThanOrEqual(155);
    expect(clipped.endsWith("… Page 3 of 412.")).toBe(true);
    expect(clipped).not.toMatch(/from ₹|Listings from/);
    expect(clipped).not.toMatch(/\s…/);
    const unpaged = landingDescription(TWO_BHK, huge, 12345, 21000);
    expect(unpaged.length).toBeLessThanOrEqual(155);
    expect(unpaged.endsWith("…")).toBe(true);
  });

  it("writes the intro from count, price range and top localities", () => {
    const intro = landingIntro({
      criteria: TWO_BHK,
      place: "Bengaluru",
      count: 7,
      minPrice: 20000,
      maxPrice: 65000,
      medianPrice: 35000,
      topLocalities: ["Koramangala", "Indiranagar", "HSR Layout", "Whitefield"],
    });
    expect(intro).toBe(
      "7 listings of 2 BHK flats for rent in Bengaluru. Prices range from ₹20,000/month to ₹65,000/month, with a median of ₹35,000/month. Most are in Koramangala, Indiranagar and HSR Layout.",
    );
  });
});

describe("sibling links", () => {
  it("offers the other BHKs and the all-BHK landing", () => {
    expect(bhkSiblings(TWO_BHK).map(landingPath)).toEqual([
      "/rent/flats-in-bengaluru",
      "/rent/1-bhk-flats-in-bengaluru",
      "/rent/3-bhk-flats-in-bengaluru",
      "/rent/4-bhk-flats-in-bengaluru",
    ]);
    expect(bhkSiblings({ ...TWO_BHK, group: "plots", bedrooms: null, listingType: "SALE" })).toEqual([]);
  });

  it("switches rent and buy where the grammar allows", () => {
    expect(landingPath(purposeSwitch(TWO_BHK)!)).toBe("/buy/2-bhk-flats-in-bengaluru");
    expect(purposeSwitch({ listingType: "SALE", group: "plots", citySlug: "pune" })).toBeNull();
  });
});

describe("locality hub words", () => {
  it("titles and describes per §3.2", () => {
    expect(localityHubTitle("Koramangala", "Bengaluru")).toBe("Flats and houses in Koramangala, Bengaluru");
    expect(
      localityHubDescription({ localityName: "Koramangala", cityName: "Bengaluru", count: 9, minRent: 18000, minSalePrice: 9_500_000 }),
    ).toBe("9 homes in Koramangala, Bengaluru. Rents from ₹18,000/month, prices from ₹95 Lakh. From owners and agents.");
    expect(
      localityHubDescription({ localityName: "Powai", cityName: "Mumbai", count: 0, minRent: null, minSalePrice: null }),
    ).toMatch(/^No homes are listed in Powai, Mumbai/);
  });
});

describe("locality hub intro", () => {
  it("counts by purpose and quotes the lowest prices", () => {
    expect(
      localityHubIntro({ place: "Powai, Mumbai", count: 3, rentCount: 2, saleCount: 1, minRent: 42000, minSalePrice: 15_400_000 }),
    ).toBe("3 homes in Powai, Mumbai: 2 for rent and 1 for sale. Rents start at ₹42,000/month. Homes for sale start at ₹1.54 Cr.");
    expect(localityHubIntro({ place: "Powai, Mumbai", count: 0, rentCount: 0, saleCount: 0, minRent: null, minSalePrice: null })).toBe(
      "No homes are listed in Powai, Mumbai right now.",
    );
  });
});
