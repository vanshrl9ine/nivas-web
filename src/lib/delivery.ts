/**
 * The seller's delivery report (F-08): what each paid placement delivered,
 * in words a seller reads. Figures come from the server's counts only.
 */
import type { DeliveryDay, PlacementDelivery, PlacementStatus } from "@/lib/api/types";

export const PLACEMENT_STATUS_LABELS: Record<PlacementStatus, string> = {
  LIVE: "Live",
  ENDED: "Ended",
  RELEASED: "Released early",
  MOVED: "Moved to another listing",
};

/** "40%", "2.5%", or a dash when there were no impressions to divide by. */
export function formatCtr(ctr: number | null | undefined): string {
  if (ctr === null || ctr === undefined || !Number.isFinite(ctr)) return "–";
  const percent = Math.round(ctr * 1000) / 10;
  return `${percent}%`;
}

/** "16 Dec" for an IST calendar day (YYYY-MM-DD), without a time zone shift. */
export function formatDay(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  if (!year || !month || !date) return day;
  return new Date(Date.UTC(year, month - 1, date)).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count.toLocaleString("en-IN")} ${count === 1 ? one : many}`;
}

/**
 * The "Why so few?" note: the days the listing could not be shown (closed,
 * paused or under review), named in text so colour is never the only sign.
 */
export function whySoFew(placement: Pick<PlacementDelivery, "ineligibleDays">): string | null {
  const days = placement.ineligibleDays ?? [];
  if (days.length === 0) return null;
  const shown = days.slice(0, 5).map(formatDay).join(", ");
  const more = days.length > 5 ? ` and ${days.length - 5} more` : "";
  return `Why so few? Your listing could not be shown on ${plural(days.length, "day")} (${shown}${more}) because it was closed, paused or under review. Promoted homes are shown only while the listing is live.`;
}

/** One sentence per day, for the chart's hover line and screen readers. */
export function dayLabel(day: DeliveryDay): string {
  const base = `${formatDay(day.day)}: ${plural(day.impressions, "impression")}, ${plural(day.clicks, "click")}, ${plural(day.leads, "enquiry", "enquiries")}`;
  return day.eligible ? base : `${base} (listing not live)`;
}

/** The tallest bar the chart scales to; at least 1 so an empty week draws flat. */
export function chartMax(days: readonly DeliveryDay[]): number {
  return Math.max(1, ...days.map((day) => day.impressions));
}

/** The CSV file name when the server sends none. */
export function deliveryCsvFilename(orderId: string): string {
  return `delivery-${orderId.slice(0, 8)}.csv`;
}
