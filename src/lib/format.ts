/**
 * Display helpers.
 *
 * Prices are Indian-market amounts, so they are formatted in lakhs and crores
 * rather than as raw numbers — "₹1.2 Cr" is what a listing site shows, and
 * "₹12,000,000" is not how anyone in the market reads it.
 */

const CRORE = 10_000_000;
const LAKH = 100_000;

export function formatPrice(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";

  if (value >= CRORE) {
    return `₹${trim(value / CRORE)} Cr`;
  }
  if (value >= LAKH) {
    const lakhs = Number((value / LAKH).toFixed(2));
    // Just under a crore, two-decimal rounding produces "100 L" — arithmetically
    // right and not how anyone says it. Promote to crores instead.
    return lakhs >= 100 ? `₹${trim(value / CRORE)} Cr` : `₹${lakhs} L`;
  }
  if (value >= 1000) {
    return `₹${new Intl.NumberFormat("en-IN").format(Math.round(value))}`;
  }
  return `₹${trim(value)}`;
}

/** Rent reads per-month; a sale price does not. */
export function formatPriceFor(
  value: number | null | undefined,
  listingType: "SALE" | "RENT",
): string {
  const formatted = formatPrice(value);
  return listingType === "RENT" && formatted !== "—" ? `${formatted}/mo` : formatted;
}

export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return new Intl.NumberFormat("en-IN").format(value);
}

export function formatArea(sqft: number | null | undefined): string {
  return sqft ? `${formatNumber(sqft)} sq.ft` : "—";
}

/** SEMI_FURNISHED -> "Semi furnished". Matches the backend's facet labels. */
export function humanise(value: string | null | undefined): string {
  if (!value) return "—";
  const spaced = value.replace(/_/g, " ").toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export function formatBedrooms(bedrooms: number | null | undefined): string {
  if (bedrooms === null || bedrooms === undefined) return "—";
  return bedrooms === 0 ? "Studio" : `${bedrooms} BHK`;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(date);
}

/** Date and time, in the viewer's zone unless one is given (tests pin it). */
export function formatDateTime(iso: string | null | undefined, timeZone?: string): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone }).format(
    date,
  );
}

/**
 * Exact money, for orders and invoices — "₹1,180.00", not "₹1,180" or "₹1.18 K".
 * A bill is the one place where the lakh/crore shorthand of formatPrice is wrong.
 */
export function formatRupees(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

/**
 * For the invoice lines the API sends only in paise (the tax split). Where it
 * sends rupees as well, use those: the server has already done this division.
 */
export function formatPaise(paise: number | null | undefined): string {
  if (paise === null || paise === undefined) return "—";
  // Integer arithmetic first, so 1999 paise is 19.99 and not 19.990000000000002.
  return formatRupees(Math.trunc(paise) / 100);
}

/** A response time: "12 min", "3.5 h", "2 d". Null means nothing to measure yet. */
export function formatMinutes(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || Number.isNaN(minutes)) return "—";
  if (minutes < 1) return "under a minute";
  if (minutes < 60) return `${Math.round(minutes)} min`;
  const hours = minutes / 60;
  if (hours < 48) return `${trimOne(hours)} h`;
  return `${trimOne(hours / 24)} d`;
}

/**
 * ISO instant -> the value a `<input type="datetime-local">` takes, in local
 * time. The input has no notion of zones, so it must be fed local wall-clock
 * time or a follow-up set for 9am shows up as 3:30am.
 */
export function toDateTimeLocal(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (value: number) => String(value).padStart(2, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

/** The reverse: local wall-clock time from the input -> an ISO instant for the API. */
export function fromDateTimeLocal(value: string): string | null {
  if (!value) return null;
  // Without a zone suffix, Date parses "YYYY-MM-DDTHH:mm" as local time.
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function formatRelative(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";

  const seconds = Math.round((date.getTime() - Date.now()) / 1000);
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ["year", 31_536_000],
    ["month", 2_592_000],
    ["day", 86_400],
    ["hour", 3_600],
    ["minute", 60],
  ];

  const formatter = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  for (const [unit, secondsPerUnit] of units) {
    if (Math.abs(seconds) >= secondsPerUnit) {
      return formatter.format(Math.round(seconds / secondsPerUnit), unit);
    }
  }
  return "just now";
}

function trimOne(value: number): string {
  return Number(value.toFixed(1)).toString();
}

function trim(value: number): string {
  // 1.20 -> "1.2", 1.00 -> "1"
  return Number(value.toFixed(2)).toString();
}
