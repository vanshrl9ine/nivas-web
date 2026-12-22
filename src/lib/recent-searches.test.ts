import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  clearRecentSearches,
  looksPersonal,
  readRecentSearches,
  rememberSearch,
} from "./recent-searches";

describe("recent searches", () => {
  const store = new Map<string, string>();

  beforeEach(() => {
    store.clear();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => void store.set(key, value),
        removeItem: (key: string) => void store.delete(key),
      },
    });
  });
  afterEach(() => void vi.unstubAllGlobals());

  it("keeps the last five, newest first, without duplicates", () => {
    for (const q of ["one", "two", "three", "four", "five", "two", "six"]) rememberSearch({ q });
    expect(readRecentSearches().map((recent) => recent.href)).toEqual(
      ["six", "two", "five", "four", "three"].map((q) => `/search?q=${q}`),
    );
    clearRecentSearches();
    expect(readRecentSearches()).toEqual([]);
  });

  it("names a search in words and keeps its filters, never where the person was", () => {
    rememberSearch({
      city: "Bengaluru",
      localitySlugs: ["bengaluru-koramangala"],
      listingType: "RENT",
      bedrooms: [2],
      lat: 12.9,
      lon: 77.6,
      radiusKm: 5,
      polygon: "1,1;2,2;3,3",
      sort: "DISTANCE",
      page: 2,
    });
    expect(readRecentSearches()).toEqual([
      {
        label: "2 BHK to rent in Koramangala, Bengaluru",
        href: "/search?city=Bengaluru&localitySlugs=bengaluru-koramangala&listingType=RENT&bedrooms=2",
      },
    ]);
  });

  it("keeps searches apart that differ only in filters, and names those filters", () => {
    rememberSearch({ q: "villa", furnishing: ["FULLY_FURNISHED"] });
    rememberSearch({ q: "villa", amenities: ["LIFT", "GYM"], sellerType: "OWNER" });
    rememberSearch({ q: "villa", propertyTypes: ["VILLA", "PLOT"], minAreaSqft: 600, maxAreaSqft: 1200 });
    rememberSearch({ q: "villa", minAreaSqft: 600 });
    rememberSearch({ q: "villa", maxAreaSqft: 1200 });
    expect(readRecentSearches().map((recent) => recent.label)).toEqual([
      'Homes matching "villa" · up to 1,200 sq.ft',
      'Homes matching "villa" · from 600 sq.ft',
      'Homes matching "villa" · Villa or Plot · 600 to 1,200 sq.ft',
      'Homes matching "villa" · Owner only · Lift, Gym',
      'Homes matching "villa" · Fully furnished',
    ]);
  });

  it("keeps a search once, however its filters were ordered or its text capitalised", () => {
    rememberSearch({ city: "Pune", amenities: ["LIFT", "GYM"], bedrooms: [2, 3] });
    rememberSearch({ city: "pune", amenities: ["GYM", "LIFT"], bedrooms: [3, 2] });
    expect(readRecentSearches()).toHaveLength(1);
    rememberSearch({ city: "Pune", amenities: ["GYM"], bedrooms: [2, 3] });
    expect(readRecentSearches()).toHaveLength(2);
  });

  it("names every locality of a search in more than two", () => {
    for (const rest of [["hebbal", "indiranagar"], ["whitefield", "hsr-layout"]]) {
      rememberSearch({ city: "Bengaluru", localitySlugs: ["koramangala", ...rest].map((slug) => `bengaluru-${slug}`) });
    }
    expect(readRecentSearches().map((recent) => recent.label)).toEqual([
      "Homes in Koramangala and 2 more localities, Bengaluru · Whitefield, Hsr Layout",
      "Homes in Koramangala and 2 more localities, Bengaluru · Hebbal, Indiranagar",
    ]);
  });

  it("keeps no empty search, phone number or email address", () => {
    rememberSearch({});
    rememberSearch({ lat: 12.9, lon: 77.6 });
    rememberSearch({ q: "call 98765 43210" });
    rememberSearch({ q: "flat", city: "a@b.in" });
    expect(store.size).toBe(0);
  });

  it("tells a phone number or email address from a search", () => {
    for (const text of [
      "9876543210", "98765-43210", "(080) 2345 6789", "+91 98765", "0091.98765.43210", "९८७६५४३२१०",
      "98765\u201343210", "98765,43210", "98765_43210", "98765*43210", "my no 98765|43210", "98765 / 43210",
      "priya@example.com", "priya @ example.com",
    ]) {
      expect(looksPersonal(text), text).toBe(true);
    }
    for (const text of ["2 bhk koramangala", "560034", "sector 62 under 45000", "3+1 bhk", "15000000", "25,000 to 35,000"]) {
      expect(looksPersonal(text), text).toBe(false);
    }
  });

  it("ignores damaged or foreign entries, and storage that is blocked", () => {
    store.set("nivas.recentSearches", "{not json");
    expect(readRecentSearches()).toEqual([]);
    store.set(
      "nivas.recentSearches",
      JSON.stringify([null, 1, { label: "x", href: "javascript:alert(1)" }, { label: "y", href: "/search?q=y" }]),
    );
    expect(readRecentSearches()).toEqual([{ label: "y", href: "/search?q=y" }]);

    const blocked = () => {
      throw new Error("blocked");
    };
    vi.stubGlobal("window", {
      localStorage: { getItem: blocked, setItem: blocked, removeItem: blocked },
    });
    expect(readRecentSearches()).toEqual([]);
    expect(() => {
      rememberSearch({ q: "villa" });
      clearRecentSearches();
    }).not.toThrow();
  });
});
