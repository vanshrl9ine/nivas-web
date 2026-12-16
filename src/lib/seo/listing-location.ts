import type { SeoListingDetail } from "@/lib/api/types-seo";

import { redactContactDetails } from "./redact";

/**
 * What a public page may say about where a listing is (F-27, FE1-17). The API
 * already projects it (no `addressLine` and 2-decimal coordinates for a
 * private address); the page applies the same rule again so a payload that
 * slipped through still can't put a street or a precise pin in HTML, RSC or
 * JSON-LD.
 */

type Located = Pick<SeoListingDetail, "addressVisibility" | "addressLine" | "latitude" | "longitude">;

/** About 1 km: the precision of a private address's pin. */
export const PRIVATE_DECIMALS = 2;
/** About 100 m: a public address. */
export const PUBLIC_DECIMALS = 3;

/** The street line, only for an address the seller made public; contact details redacted. */
export function publicAddressLine(listing: Located): string | null {
  if (listing.addressVisibility !== "PUBLIC") return null;
  const line = listing.addressLine?.trim();
  return line ? redactContactDetails(line) : null;
}

function round(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/** The pin a page may show: 2 decimals unless the address is public (3). Null without both. */
export function publicCoordinates(listing: Located): { latitude: number; longitude: number } | null {
  const { latitude, longitude } = listing;
  if (latitude == null || longitude == null || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  const decimals = listing.addressVisibility === "PUBLIC" ? PUBLIC_DECIMALS : PRIVATE_DECIMALS;
  return { latitude: round(latitude, decimals), longitude: round(longitude, decimals) };
}

/**
 * A link to the area on OpenStreetMap, from the rounded pin. A plain link: the
 * page itself loads nothing from a map provider (map tiles are off unless
 * `NEXT_PUBLIC_MAP_TILES_URL` is set).
 */
export function areaMapHref(pin: { latitude: number; longitude: number }, isPublic: boolean): string {
  const zoom = isPublic ? 17 : 15;
  return `https://www.openstreetmap.org/?mlat=${pin.latitude}&mlon=${pin.longitude}#map=${zoom}/${pin.latitude}/${pin.longitude}`;
}
