/**
 * The pure parts of the search map (F-37): what it asks `/search/map` for,
 * and how it labels what comes back. Kept apart from Leaflet so they can be
 * tested without a browser.
 */
import type { MapCluster, MapPin, MapQuery, PlaceCity, SearchCriteria } from "@/lib/api/types";
import { formatPrice } from "@/lib/format";

/** §3: a drawn area has at most 20 corners. */
export const MAX_POLYGON_VERTICES = 20;

/** Below this zoom the API always answers with clusters. */
export const PIN_ZOOM = 13;

export interface LatLon {
  lat: number;
  lon: number;
}

export interface Bounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

/** Where the map opens when the search names no city we know: all of India. */
export const INDIA_VIEW = { center: { lat: 22.5, lon: 79 }, zoom: 5 };

const round = (value: number, places = 5) => Number(value.toFixed(places));

/** `minLon,minLat,maxLon,maxLat`, as the API reads it. */
export function bboxParam(bounds: Bounds): string {
  return [bounds.west, bounds.south, bounds.east, bounds.north].map((n) => round(n)).join(",");
}

/** `lat,lon;lat,lon;…`, or undefined for fewer than three corners (not an area). */
export function polygonParam(points: readonly LatLon[]): string | undefined {
  if (points.length < 3) return undefined;
  return points
    .slice(0, MAX_POLYGON_VERTICES)
    .map((point) => `${round(point.lat)},${round(point.lon)}`)
    .join(";");
}

/**
 * The map request for these criteria and this view. Sorting and paging mean
 * nothing on a map; a drawn area replaces any area already in the criteria.
 */
export function mapQuery(
  criteria: SearchCriteria,
  bounds: Bounds,
  zoom: number,
  polygon: readonly LatLon[],
): MapQuery {
  const { sort, page, size, polygon: ignored, ...rest } = criteria;
  void sort;
  void page;
  void size;
  void ignored;
  const area = polygonParam(polygon);
  return {
    ...rest,
    bbox: bboxParam(bounds),
    zoom: Math.round(zoom),
    ...(area ? { polygon: area } : {}),
  };
}

/** Where to open the map: the search's point, else its city, else India. */
export function initialView(
  criteria: SearchCriteria,
  cities: readonly PlaceCity[],
): { center: LatLon; zoom: number } {
  if (criteria.lat !== undefined && criteria.lon !== undefined) {
    return { center: { lat: criteria.lat, lon: criteria.lon }, zoom: 14 };
  }
  const wanted = criteria.city?.toLowerCase();
  const city = wanted
    ? cities.find((entry) => entry.slug === wanted || entry.name.toLowerCase() === wanted)
    : undefined;
  if (city) return { center: { lat: city.latitude, lon: city.longitude }, zoom: 12 };
  return INDIA_VIEW;
}

/** "2 BHK" for 2 bedrooms, "Studio" for 0, nothing when unknown. */
function bedroomsLabel(bedrooms: number | null): string | null {
  if (bedrooms === null || bedrooms === undefined) return null;
  return bedrooms === 0 ? "Studio" : `${bedrooms} BHK`;
}

/** The short text on a pin: the price, and per month for rent. */
export function pinText(pin: MapPin): string {
  return pin.listingType === "RENT" ? `${formatPrice(pin.price)}/mo` : formatPrice(pin.price);
}

/** The accessible name of a pin. */
export function pinName(pin: MapPin): string {
  const what = [bedroomsLabel(pin.bedrooms), pin.listingType === "RENT" ? "for rent" : "for sale"]
    .filter(Boolean)
    .join(" ");
  return `${what}, ${pinText(pin)}`;
}

/** The accessible name of a cluster. */
export function clusterName(cluster: MapCluster): string {
  return `${cluster.count} ${cluster.count === 1 ? "home" : "homes"} here. Zoom in to see them.`;
}
