import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { LocalityResponse, PlaceCity } from "@/lib/api/types";

import {
  cityOptions,
  cityOptionsFromNames,
  filterLocalities,
  findCity,
  localityForSuggestion,
  locationMethod,
  mapTilesConfigured,
  pincodeProblem,
} from "./location";
import { LocationFields } from "./location-fields";

const PLACES: PlaceCity[] = [
  {
    slug: "bengaluru",
    name: "Bengaluru",
    state: "Karnataka",
    latitude: 12.97,
    longitude: 77.59,
    active: true,
    pincodePrefixes: ["560", "561", "562"],
  },
  {
    slug: "pune",
    name: "Pune",
    state: "Maharashtra",
    latitude: 18.52,
    longitude: 73.85,
    active: true,
    pincodePrefixes: [],
  },
];
const CITIES = cityOptions(PLACES);
const BENGALURU = findCity(CITIES, "Bengaluru");

function locality(name: string, latitude: number | null = 12.93): LocalityResponse {
  const urlSlug = name.toLowerCase().replace(/\s+/g, "-");
  return {
    id: `id-${urlSlug}`,
    slug: `bengaluru-${urlSlug}`,
    urlSlug,
    name,
    city: "Bengaluru",
    state: "Karnataka",
    latitude,
    longitude: latitude === null ? null : 77.62,
  };
}

describe("pincodeProblem", () => {
  it("refuses 366607 for Bengaluru with the agreed copy", () => {
    expect(pincodeProblem("366607", BENGALURU)).toBe("This pincode isn't in Bengaluru");
  });

  it("accepts a pincode under one of the city's prefixes, and a blank one", () => {
    expect(pincodeProblem("560034", BENGALURU)).toBeNull();
    expect(pincodeProblem("562157", BENGALURU)).toBeNull();
    expect(pincodeProblem("", BENGALURU)).toBeNull();
    expect(pincodeProblem(null, BENGALURU)).toBeNull();
  });

  it("asks for six digits before checking the city", () => {
    expect(pincodeProblem("5600", BENGALURU)).toBe("Enter a 6-digit pincode.");
    expect(pincodeProblem("056003", BENGALURU)).toBe("Enter a 6-digit pincode.");
    expect(pincodeProblem("56003a", BENGALURU)).toBe("Enter a 6-digit pincode.");
  });

  it("does not guess for a city without prefixes (before BE1-17) or an unknown city", () => {
    expect(pincodeProblem("366607", findCity(CITIES, "pune"))).toBeNull();
    expect(pincodeProblem("366607", undefined)).toBeNull();
  });
});

describe("cities", () => {
  it("finds a city by name or slug, ignoring case", () => {
    expect(findCity(CITIES, "bengaluru")?.name).toBe("Bengaluru");
    expect(findCity(CITIES, " Pune ")?.state).toBe("Maharashtra");
    expect(findCity(CITIES, "Mysuru")).toBeUndefined();
  });

  it("falls back to bare city names with no pincode check", () => {
    expect(cityOptionsFromNames(["New Delhi"])).toEqual([
      { slug: "new-delhi", name: "New Delhi", state: "", pincodePrefixes: [] },
    ]);
  });
});

describe("localities", () => {
  const loaded = [locality("Koramangala"), locality("HSR Layout"), locality("Indiranagar")];

  it("matches a suggestion to a loaded locality by slug, then by name", () => {
    expect(localityForSuggestion(loaded, { slug: "bengaluru-hsr-layout", name: "x" })?.id).toBe(
      "id-hsr-layout",
    );
    expect(localityForSuggestion(loaded, { slug: "other", name: "indiranagar" })?.id).toBe(
      "id-indiranagar",
    );
    expect(localityForSuggestion(loaded, { slug: "other", name: "Whitefield" })).toBeUndefined();
  });

  it("filters the loaded list when the suggest endpoint is not answering", () => {
    expect(filterLocalities(loaded, "ra").map((entry) => entry.name)).toEqual([
      "Koramangala",
      "Indiranagar",
    ]);
    expect(filterLocalities(loaded, "", 2)).toHaveLength(2);
  });
});

describe("locationMethod", () => {
  it("reports typed coordinates over a moved pin over the locality centre", () => {
    expect(locationMethod({ manual: false, pin: false })).toBe("locality_centroid");
    expect(locationMethod({ manual: false, pin: true })).toBe("map_pin");
    expect(locationMethod({ manual: true, pin: true })).toBe("manual_coordinates");
  });
});

describe("LocationFields", () => {
  function render(errors: Record<string, string> = {}) {
    return renderToStaticMarkup(
      createElement(LocationFields, {
        value: {
          city: "Bengaluru",
          localityId: null,
          addressLine: "",
          state: "Karnataka",
          pincode: "366607",
          latitude: null,
          longitude: null,
        },
        cities: CITIES,
        errors,
        onChange: () => {},
        onCoordinates: () => {},
        onFieldError: () => {},
      }),
    );
  }

  it("keeps raw coordinates out of the way until Advanced is opened", () => {
    const markup = render();
    expect(markup).toContain("Advanced: exact coordinates");
    expect(markup).not.toContain('id="latitude"');
    expect(markup).toContain('role="combobox"');
  });

  it("opens Advanced by itself when a coordinate has an error", () => {
    const markup = render({ latitude: "Latitude is required to publish" });
    expect(markup).toContain('id="latitude"');
    expect(markup).toContain("Latitude is required to publish");
  });

  it("shows the pincode error under the pincode", () => {
    const markup = render({ pincode: "This pincode isn't in Bengaluru" });
    expect(markup).toMatch(/id="pincode-error"[^>]*>This pincode isn(&#x27;|')t in Bengaluru/);
  });

  it("offers no map, and so requests no tiles, without a tile URL", () => {
    expect(mapTilesConfigured("")).toBe(false);
    expect(mapTilesConfigured(undefined)).toBe(false);
    expect(mapTilesConfigured("https://tiles.example/{z}/{x}/{y}.png")).toBe(true);
    expect(render()).not.toContain("Pin on the map");
  });
});
