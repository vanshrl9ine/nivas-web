import type { PropertyType } from "@/lib/api/types";
import type { NearbyLocality, SearchStats } from "@/lib/api/types-seo";
import { formatNumber } from "@/lib/format";
import type { FaqEntry } from "@/lib/seo/jsonld";
import { listingPriceText } from "@/lib/seo/listing-text";

/**
 * The words of the city and locality guides (FE1-14, F-20). Every sentence is
 * built from numbers the stats endpoints returned, with their "as of" date;
 * nothing is written by hand per place and nothing is guessed. No ratings and
 * no review text anywhere (DEC-14).
 */

/** An FAQ needs at least three questions to be worth a section, and never more than six. */
export const FAQ_MIN = 3;
export const FAQ_MAX = 6;
/** Below this many live listings a place gets no FAQ (its hub is noindex anyway). */
export const FAQ_MIN_LISTINGS = 3;
/** Nearby localities named in the FAQ answer; the list section shows all with listings. */
const NEARBY_IN_ANSWER = 3;
/** Median-rent questions: the BHKs with the most listings. */
const RENT_QUESTIONS = 2;

export interface GuidePlace {
  /** "Koramangala" or "Bengaluru": the name used in headings and questions. */
  name: string;
  /** "Koramangala, Bengaluru" or "Bengaluru": the full name used in answers. */
  fullName: string;
  kind: "city" | "locality";
}

export interface GuideFaqEntry extends FaqEntry {
  /** GA `question_key` for `faq_expanded`: the kind of question, never the text. */
  key: string;
}

export interface GlanceRow {
  label: string;
  value: string;
}

const TYPE_NOUNS: Readonly<Record<PropertyType, [string, string]>> = {
  APARTMENT: ["apartment", "apartments"],
  INDEPENDENT_HOUSE: ["independent house", "independent houses"],
  VILLA: ["villa", "villas"],
  PENTHOUSE: ["penthouse", "penthouses"],
  STUDIO: ["studio apartment", "studio apartments"],
  PLOT: ["plot", "plots"],
  OFFICE: ["office space", "office spaces"],
  SHOP: ["shop", "shops"],
};

function count(n: number, one: string, many: string): string {
  return `${formatNumber(n)} ${n === 1 ? one : many}`;
}

function sentenceList(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

const AS_OF = /^\d{4}-\d{2}-\d{2}$/;

/** "2026-12-17" (an IST date) → "17 December 2026"; null when the API sent something else. */
export function asOfText(asOf: string | null | undefined): string | null {
  if (!asOf || !AS_OF.test(asOf)) return null;
  const date = new Date(`${asOf}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(date);
}

export function liveTotal(stats: SearchStats): number {
  return (stats.live?.rent ?? 0) + (stats.live?.sale ?? 0);
}

function rentText(amount: number): string {
  return `₹${formatNumber(Math.round(amount))} a month`;
}

function saleRangeText(range: NonNullable<SearchStats["salePrice"]>): string {
  return `${listingPriceText(range.min, "SALE")} to ${listingPriceText(range.max, "SALE")}`;
}

function typeMixText(mix: SearchStats["typeMix"]): string[] {
  return [...(mix ?? [])]
    .filter((row) => row.count > 0 && TYPE_NOUNS[row.propertyType])
    .sort((a, b) => b.count - a.count)
    .map((row) => count(row.count, ...TYPE_NOUNS[row.propertyType]));
}

function rentRows(stats: SearchStats) {
  return [...(stats.medianRentByBhk ?? [])].filter((row) => row.count > 0 && row.median > 0);
}

/** The "{place} at a glance" rows, in reading order. Empty when nothing is live. */
export function glanceRows(stats: SearchStats): GlanceRow[] {
  if (liveTotal(stats) === 0) return [];
  const rows: GlanceRow[] = [
    { label: "Homes for rent", value: formatNumber(stats.live.rent) },
    { label: "Homes for sale", value: formatNumber(stats.live.sale) },
  ];
  for (const row of rentRows(stats).sort((a, b) => a.bedrooms - b.bedrooms)) {
    const size = row.bedrooms === 0 ? "studio" : `${row.bedrooms} BHK`;
    rows.push({
      label: `Median rent, ${size}`,
      value: `${rentText(row.median)} (${count(row.count, "listing", "listings")})`,
    });
  }
  if (stats.salePrice && stats.salePrice.count > 0) {
    rows.push({
      label: "Sale prices",
      value: `${saleRangeText(stats.salePrice)} (${count(stats.salePrice.count, "listing", "listings")})`,
    });
  }
  const owners = stats.ownerListings;
  if (owners && owners.rent + owners.sale > 0) {
    rows.push({ label: "Listed by owners", value: `${formatNumber(owners.rent)} for rent, ${formatNumber(owners.sale)} for sale` });
  }
  const mix = typeMixText(stats.typeMix);
  if (mix.length > 0) rows.push({ label: "Property types", value: mix.join(", ") });
  return rows;
}

/**
 * 3–6 questions answered only from the returned numbers, each answer carrying
 * a number and the date. Empty when the place has fewer than three live
 * listings, the date is unusable, or fewer than three questions have data.
 */
export function guideFaq(place: GuidePlace, stats: SearchStats, nearby: readonly NearbyLocality[] = []): GuideFaqEntry[] {
  const date = asOfText(stats.asOf);
  if (!date || liveTotal(stats) < FAQ_MIN_LISTINGS) return [];
  const asOf = `As of ${date}`;
  const entries: GuideFaqEntry[] = [];

  entries.push({
    key: "live_listings",
    question: `How many homes are listed in ${place.name}?`,
    answer: `${asOf}, ${count(stats.live.rent, "home", "homes")} for rent and ${count(stats.live.sale, "home", "homes")} for sale are listed in ${place.fullName} on Nivas.`,
  });

  const rents = rentRows(stats)
    .sort((a, b) => b.count - a.count || a.bedrooms - b.bedrooms)
    .slice(0, RENT_QUESTIONS);
  for (const row of rents) {
    const size = row.bedrooms === 0 ? "studio" : `${row.bedrooms} BHK`;
    entries.push({
      key: `median_rent_${row.bedrooms === 0 ? "studio" : `${row.bedrooms}bhk`}`,
      question: `What is the typical rent for a ${size} in ${place.name}?`,
      answer: `${asOf}, the median asking rent for a ${size} in ${place.fullName} is ${rentText(row.median)}, across ${count(row.count, "listing", "listings")}.`,
    });
  }

  if (stats.salePrice && stats.salePrice.count > 0) {
    entries.push({
      key: "sale_prices",
      question: `What do homes for sale cost in ${place.name}?`,
      answer: `${asOf}, homes for sale in ${place.fullName} are listed from ${saleRangeText(stats.salePrice)}, across ${count(stats.salePrice.count, "listing", "listings")}.`,
    });
  }

  const owners = stats.ownerListings;
  if (owners && owners.rent + owners.sale > 0) {
    entries.push({
      key: "owner_listings",
      question: `Can I rent or buy directly from an owner in ${place.name}?`,
      answer: `Yes. ${asOf}, ${count(owners.rent, "home", "homes")} for rent and ${count(owners.sale, "home", "homes")} for sale in ${place.fullName} are listed by their owners.`,
    });
  }

  const near = nearby.filter((locality) => locality.liveListings > 0).slice(0, NEARBY_IN_ANSWER);
  if (place.kind === "locality" && near.length > 0) {
    const names = near.map(
      (locality) =>
        `${locality.name} (${formatNumber(Number(locality.distanceKm.toFixed(1)))} km away, ${count(locality.liveListings, "listing", "listings")})`,
    );
    entries.push({
      key: "nearby_localities",
      question: `Which localities are near ${place.name}?`,
      answer: `${asOf}, the nearest localities with homes listed are ${sentenceList(names)}.`,
    });
  }

  const mix = typeMixText(stats.typeMix);
  if (mix.length > 0) {
    entries.push({
      key: "property_types",
      question: `What kinds of property are listed in ${place.name}?`,
      answer: `${asOf}, the listings in ${place.fullName} are ${sentenceList(mix)}.`,
    });
  }

  const faq = entries.slice(0, FAQ_MAX);
  return faq.length >= FAQ_MIN ? faq : [];
}
