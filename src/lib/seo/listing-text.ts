import type { ListingType, PropertyType } from "@/lib/api/types";
import type { SeoListingDetail } from "@/lib/api/types-seo";
import { formatNumber } from "@/lib/format";

/**
 * The words a listing page is indexed under (tech-design §3.2). Built from
 * structured fields only: the seller's free-text title and description are
 * never used in the H1, `<title>` or meta description, because they carry
 * junk, wrong bedroom counts and sometimes phone numbers.
 */

const TYPE_WORDS: Readonly<Record<PropertyType, string>> = {
  APARTMENT: "Apartment",
  INDEPENDENT_HOUSE: "Independent House",
  VILLA: "Villa",
  PENTHOUSE: "Penthouse",
  STUDIO: "Studio Apartment",
  PLOT: "Residential Plot",
  OFFICE: "Office Space",
  SHOP: "Shop",
};

/** Types that never take a BHK prefix (§3.2, DEC-23). */
const NO_BHK: ReadonlySet<PropertyType> = new Set(["STUDIO", "PLOT", "OFFICE", "SHOP"]);

/** Commercial listings: their detail pages are noindex (PD-D7). */
export const COMMERCIAL_TYPES: ReadonlySet<PropertyType> = new Set(["OFFICE", "SHOP"]);

type HeadlineFields = Pick<SeoListingDetail, "propertyType" | "bedrooms" | "listingType"> & {
  city: { name: string };
  locality: { name: string } | null;
};

/** "2 BHK Apartment", "Studio Apartment", "Office Space". */
export function listingSubject(fields: Pick<SeoListingDetail, "propertyType" | "bedrooms">): string {
  const type = TYPE_WORDS[fields.propertyType] ?? "Property";
  const bhk = !NO_BHK.has(fields.propertyType) && fields.bedrooms && fields.bedrooms > 0 ? fields.bedrooms : null;
  return bhk ? `${bhk} BHK ${type}` : type;
}

/** "Koramangala, Bengaluru" or "Bengaluru". */
export function listingPlace(fields: Pick<HeadlineFields, "city" | "locality">): string {
  return fields.locality ? `${fields.locality.name}, ${fields.city.name}` : fields.city.name;
}

function purpose(listingType: ListingType): string {
  return listingType === "RENT" ? "for Rent" : "for Sale";
}

/** The H1: "2 BHK Apartment for Rent in Koramangala, Bengaluru". */
export function listingHeadline(fields: HeadlineFields): string {
  return `${listingSubject(fields)} ${purpose(fields.listingType)} in ${listingPlace(fields)}`;
}

/**
 * The headline of a card summary, whose city and locality are plain names;
 * "India" stands in for a summary without a city.
 */
export function summaryHeadline(
  summary: Pick<SeoListingDetail, "propertyType" | "bedrooms" | "listingType"> & {
    city: string | null;
    localityName: string | null;
  },
): string {
  return listingHeadline({
    propertyType: summary.propertyType,
    bedrooms: summary.bedrooms,
    listingType: summary.listingType,
    city: { name: summary.city?.trim() || "India" },
    locality: summary.localityName ? { name: summary.localityName } : null,
  });
}

/** "₹63,500/month" or "₹1.54 Cr": full rupees for rent, lakh/crore for sale. */
export function listingPriceText(price: number, listingType: ListingType): string {
  if (listingType === "RENT") return `₹${formatNumber(Math.round(price))}/month`;
  if (price >= 10_000_000) return `₹${trimNumber(price / 10_000_000)} Cr`;
  if (price >= 100_000) return `₹${trimNumber(price / 100_000)} Lakh`;
  return `₹${formatNumber(Math.round(price))}`;
}

function trimNumber(value: number): string {
  return String(Number(value.toFixed(2)));
}

/** Q-2: a whole `<title>` is at most 65 characters. */
export const TITLE_LIMIT = 65;
const BRAND = " | Nivas";

/**
 * The whole `<title>` (use it as an absolute title), the most useful form that
 * fits 65 characters: "{headline}: {price} | Nivas", then without the brand,
 * then without the price, then with the city only.
 */
export function listingTitle(fields: HeadlineFields & { price: number }): string {
  const headline = listingHeadline(fields);
  const price = listingPriceText(fields.price, fields.listingType);
  const short = `${listingSubject(fields)} ${purpose(fields.listingType)} in ${fields.city.name}`;
  const candidates = [
    `${headline}: ${price}${BRAND}`,
    `${headline}: ${price}`,
    `${headline}${BRAND}`,
    headline,
    `${short}: ${price}${BRAND}`,
    `${short}: ${price}`,
    `${short}${BRAND}`,
  ];
  return candidates.find((candidate) => candidate.length <= TITLE_LIMIT) ?? short;
}

const FURNISHING_WORDS: Readonly<Record<string, string>> = {
  UNFURNISHED: "Unfurnished",
  SEMI_FURNISHED: "Semi-furnished",
  FULLY_FURNISHED: "Fully furnished",
};

const AMENITY_WORDS: Readonly<Record<string, string>> = {
  PARKING: "parking",
  LIFT: "lift",
  POWER_BACKUP: "power backup",
  SECURITY: "security",
  GYM: "gym",
  SWIMMING_POOL: "swimming pool",
  CLUBHOUSE: "clubhouse",
  PARK: "park",
  GAS_PIPELINE: "piped gas",
  WATER_SUPPLY_24X7: "24x7 water",
  RAIN_WATER_HARVESTING: "rainwater harvesting",
  VASTU_COMPLIANT: "vastu compliant",
  PET_FRIENDLY: "pet friendly",
  WHEELCHAIR_ACCESSIBLE: "wheelchair access",
  GATED_COMMUNITY: "gated community",
};

export const DESCRIPTION_BUDGET = 155;

function monthYear(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en-IN", { month: "short", year: "numeric", timeZone: "Asia/Kolkata" }).format(date);
}

/**
 * The meta description (≤ 155 characters): "Semi-furnished 2 BHK apartment,
 * 900 sq ft, for rent in Koramangala, Bengaluru at ₹63,500/month. Available
 * Jan 2027. Lift, parking." Optional parts are dropped from the end to fit.
 */
export function listingDescription(
  fields: HeadlineFields &
    Pick<SeoListingDetail, "price" | "furnishing" | "carpetAreaSqft" | "availableFrom" | "amenities">,
): string {
  const subject = listingSubject(fields);
  const furnished = fields.furnishing ? FURNISHING_WORDS[fields.furnishing] : null;
  const what = furnished ? `${furnished} ${lowerFirst(subject)}` : subject;
  const area = fields.carpetAreaSqft ? `, ${formatNumber(fields.carpetAreaSqft)} sq ft` : "";
  const lead = `${what}${area}, ${purpose(fields.listingType).toLowerCase()} in ${listingPlace(fields)} at ${listingPriceText(fields.price, fields.listingType)}.`;

  const extras: string[] = [];
  const available = monthYear(fields.availableFrom);
  if (available) extras.push(`Available ${available}.`);
  const amenities = fields.amenities
    .map((amenity) => AMENITY_WORDS[amenity])
    .filter(Boolean)
    .slice(0, 3);
  if (amenities.length) extras.push(`${upperFirst(amenities.join(", "))}.`);

  let text = lead;
  for (const extra of extras) {
    if (`${text} ${extra}`.length > DESCRIPTION_BUDGET) break;
    text = `${text} ${extra}`;
  }
  return text.length <= DESCRIPTION_BUDGET ? text : `${text.slice(0, DESCRIPTION_BUDGET - 1).trimEnd()}…`;
}

function lowerFirst(value: string): string {
  // "2 BHK Apartment" -> "2 BHK apartment"; keeps "BHK" upper case.
  return value.replace(/\b([A-Z])([a-z]+)/g, (_, first: string, rest: string) => first.toLowerCase() + rest);
}

function upperFirst(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
