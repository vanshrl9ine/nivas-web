/**
 * Compare homes (F-38): which homes, and the rows shown side by side. The
 * listing fields are formatted here; any further rows the API sends (floor,
 * facing, …) follow as it words them.
 */
import type { CompareResponse, CompareRow } from "@/lib/api/types";
import { formatArea, formatBedrooms, formatPrice, formatPriceFor, humanise } from "@/lib/format";
import { generatedHeadline, type HeadlineSource } from "@/lib/listing-headline";

export const MAX_COMPARE = 4;
export const MIN_COMPARE = 2;

/** A listing id (UUID) or ref; anything else in the URL is dropped. */
const ID_PATTERN = /^[A-Za-z0-9-]{6,40}$/;

/** The homes named in `?ids=`: valid, without repeats, at most four. */
export function compareIds(param: string | null | undefined): string[] {
  const ids = (param ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter((id) => ID_PATTERN.test(id));
  return [...new Set(ids)].slice(0, MAX_COMPARE);
}

export function compareHref(ids: readonly string[]): string {
  return `/compare?ids=${ids.slice(0, MAX_COMPARE).join(",")}`;
}

type Listing = CompareResponse["listings"][number];

const OWN_ROWS: { label: string; value: (listing: Listing) => string }[] = [
  {
    label: "Price",
    value: (l) => (l.listingType ? formatPriceFor(l.price, l.listingType) : formatPrice(l.price)),
  },
  { label: "Bedrooms", value: (l) => formatBedrooms(l.bedrooms) },
  { label: "Area", value: (l) => formatArea(l.carpetAreaSqft ?? l.areaSqft) },
  { label: "Furnishing", value: (l) => (l.furnishing ? humanise(l.furnishing) : "—") },
  { label: "Locality", value: (l) => l.localityName ?? "—" },
  { label: "City", value: (l) => l.city ?? "—" },
  { label: "Type", value: (l) => (l.propertyType ? humanise(l.propertyType) : "—") },
];

/** API enum values such as "NORTH_EAST" read as "North east"; other text is left alone. */
function readable(value: string): string {
  return /^[A-Z][A-Z_]+$/.test(value) ? humanise(value) : value;
}

/** Rows the API sends that the listing fields above already cover. */
const COVERED = /^(price|bedrooms|bhk|carpet area|area|furnishing|locality|city|type)\b/i;

/** The table's rows: listing fields first, then the API's other rows. */
export function compareRows(data: CompareResponse): CompareRow[] {
  const own = OWN_ROWS.map(({ label, value }) => {
    const values = data.listings.map(value);
    return { label, values, differs: new Set(values).size > 1 };
  });
  const extra = data.rows
    .filter((row) => !COVERED.test(row.label) && row.values.length === data.listings.length)
    .map((row) => ({ ...row, values: row.values.map(readable) }));
  return [...own, ...extra];
}

/**
 * The short name a shortlisted home is ticked by: "2 BHK · Koramangala", or
 * the generated headline when neither is known. Never the seller's title:
 * /compare is open to anyone with the link (W2-GATE-4).
 */
export function compareShortName(home: HeadlineSource): string {
  const parts = [formatBedrooms(home.bedrooms), home.localityName].filter(
    (part) => part && part !== "—",
  );
  return parts.length > 0 ? parts.join(" · ") : generatedHeadline(home);
}
