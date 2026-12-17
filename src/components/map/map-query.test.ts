import { describe, expect, it } from "vitest";

import {
  INDIA_VIEW,
  MAX_POLYGON_VERTICES,
  bboxParam,
  clusterName,
  initialView,
  mapQuery,
  pinName,
  pinText,
  polygonParam,
} from "@/components/map/map-query";
import type { MapPin, PlaceCity } from "@/lib/api/types";

const bounds = { west: 77.512345678, south: 12.9, east: 77.7, north: 13.05 };

const pin: MapPin = {
  id: "11111111-1111-4111-8111-111111111111",
  ref: "b1r2k0a1",
  slug: "2-bhk-koramangala",
  lat: 12.935,
  lon: 77.625,
  price: 52000,
  bedrooms: 2,
  listingType: "RENT",
};

describe("search map query (FE1-21)", () => {
  it("writes the box as minLon,minLat,maxLon,maxLat", () => {
    expect(bboxParam(bounds)).toBe("77.51235,12.9,77.7,13.05");
  });

  it("writes an area of three or more corners, at most 20", () => {
    expect(
      polygonParam([
        { lat: 1, lon: 2 },
        { lat: 3, lon: 4 },
      ]),
    ).toBeUndefined();
    expect(
      polygonParam([
        { lat: 12.9, lon: 77.6 },
        { lat: 12.95, lon: 77.6 },
        { lat: 12.95, lon: 77.65 },
      ]),
    ).toBe("12.9,77.6;12.95,77.6;12.95,77.65");
    const many = Array.from({ length: 30 }, (_, i) => ({ lat: 12 + i / 100, lon: 77 }));
    expect(polygonParam(many)?.split(";")).toHaveLength(MAX_POLYGON_VERTICES);
  });

  it("keeps the filters, drops sorting and paging, and adds the view", () => {
    const query = mapQuery(
      {
        city: "bengaluru",
        listingType: "RENT",
        bedrooms: [2],
        sort: "PRICE_ASC",
        page: 3,
        size: 24,
      },
      bounds,
      12.6,
      [],
    );
    expect(query).toEqual({
      city: "bengaluru",
      listingType: "RENT",
      bedrooms: [2],
      bbox: "77.51235,12.9,77.7,13.05",
      zoom: 13,
    });
  });

  it("sends a drawn area in place of one in the criteria", () => {
    const area = [
      { lat: 12.9, lon: 77.6 },
      { lat: 12.95, lon: 77.6 },
      { lat: 12.95, lon: 77.65 },
    ];
    expect(mapQuery({ polygon: "1,1;2,2;3,3" }, bounds, 14, area).polygon).toBe(
      "12.9,77.6;12.95,77.6;12.95,77.65",
    );
    expect(mapQuery({ polygon: "1,1;2,2;3,3" }, bounds, 14, []).polygon).toBeUndefined();
  });

  it("opens on the search's point, then its city, then India", () => {
    const cities = [
      { slug: "bengaluru", name: "Bengaluru", latitude: 12.97, longitude: 77.59 } as PlaceCity,
    ];
    expect(initialView({ lat: 12.93, lon: 77.62 }, cities)).toEqual({
      center: { lat: 12.93, lon: 77.62 },
      zoom: 14,
    });
    expect(initialView({ city: "Bengaluru" }, cities).center).toEqual({ lat: 12.97, lon: 77.59 });
    expect(initialView({ city: "atlantis" }, cities)).toBe(INDIA_VIEW);
  });

  it("labels pins and clusters in words", () => {
    expect(pinText(pin)).toBe("₹52,000/mo");
    expect(pinName(pin)).toBe("2 BHK for rent, ₹52,000/mo");
    expect(pinName({ ...pin, bedrooms: null, listingType: "SALE", price: 8500000 })).toBe(
      "for sale, ₹85 L",
    );
    expect(clusterName({ lat: 1, lon: 1, count: 12 })).toBe("12 homes here. Zoom in to see them.");
  });
});
