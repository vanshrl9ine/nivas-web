import type { CompareResponse, CompareRow } from "@/lib/api/types";
import { compareRows } from "@/lib/compare";
import { humanise } from "@/lib/format";

/**
 * The rows /compare shows (PM-SEEKER-01, DEC-112 b): the listing fields
 * `compareRows` formats, then only the API rows named here, each with its own
 * formatter. Any other row the API sends is dropped, so a field it adds later
 * (or one it should not send, such as the withdrawn "Verified", DEC-05) never
 * reaches the page, and no value is ever a raw `true`, `false` or `null`.
 */

const DASH = "—";

const count = (value: string | null | undefined) => (value && /^\d{1,3}$/.test(value.trim()) ? value.trim() : DASH);
const words = (value: string | null | undefined) =>
  value && /^[\p{L} _-]{2,40}$/u.test(value.trim()) && !/^(?:true|false|null)$/i.test(value.trim())
    ? humanise(value.trim().replace(/\s+/g, "_"))
    : DASH;

/** API row label (lower case) → the label shown and how its values read. */
const API_ROWS: Record<string, { label: string; format: (value: string | null | undefined) => string }> = {
  availability: {
    label: "Availability",
    format: (value) => (value === "Available" || value === "No longer available" ? value : DASH),
  },
  bathrooms: { label: "Bathrooms", format: count },
  possession: { label: "Possession", format: words },
  photos: { label: "Photos", format: count },
  floor: { label: "Floor", format: count },
  facing: { label: "Facing", format: words },
};

/** Labels `compareRows` builds from the listing fields itself. */
const OWN_LABELS = new Set(["Price", "Bedrooms", "Area", "Furnishing", "Locality", "City", "Type"]);

export function shownCompareRows(data: CompareResponse): CompareRow[] {
  return compareRows(data).flatMap((row) => {
    if (OWN_LABELS.has(row.label)) return [row];
    const known = API_ROWS[row.label.trim().toLowerCase()];
    if (!known) return [];
    const values = row.values.map((value) => known.format(value as string | null | undefined));
    return [{ ...row, label: known.label, values, differs: new Set(values).size > 1 }];
  });
}
