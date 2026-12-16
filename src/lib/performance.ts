/**
 * Wording for the seller's performance card (PM-12). Pure, so it is tested
 * without a browser; the card only lays these out.
 */

/** "+25%", "−10%", "No change"; null when there is nothing to compare. */
export function formatChangePercent(percent: number | null | undefined): string | null {
  if (percent === null || percent === undefined || !Number.isFinite(percent)) return null;
  const rounded = Math.round(percent);
  if (rounded === 0) return "No change";
  return rounded > 0 ? `+${rounded}%` : `−${Math.abs(rounded)}%`;
}

/**
 * The line under a figure: how it compares with the period before. The API
 * gives no percentage when the previous period was zero, so that case says
 * "up from 0" rather than an infinite rise.
 */
export function describeComparison(
  current: number,
  previous: number,
  percent: number | null | undefined,
): string {
  const change = formatChangePercent(percent);
  if (change) return `${change} on the ${previous.toLocaleString("en-IN")} before`;
  if (previous === 0)
    return current > 0 ? "Up from 0 the period before" : "None the period before either";
  return `${previous.toLocaleString("en-IN")} the period before`;
}

/** Enquiries per 100 views, to one decimal; "—" when there were no views. */
export function formatConversion(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}
