import type { LeadCounts } from "@/lib/api/types";

/** The API answers for at most 50 listings at a time (§3, BE3-05). */
export const MAX_COUNT_IDS = 50;

/** "3 enquiries (1 new)", "1 enquiry", "No enquiries yet". */
export function enquiryCountLabel(count: { total: number; new: number } | undefined): string {
  const total = count?.total ?? 0;
  if (total === 0) return "No enquiries yet";
  const noun = total === 1 ? "enquiry" : "enquiries";
  return count && count.new > 0 ? `${total} ${noun} (${count.new} new)` : `${total} ${noun}`;
}

/** The ids to ask about, de-duplicated and capped, in a stable order for caching. */
export function countIds(ids: string[]): string[] {
  return [...new Set(ids)].slice(0, MAX_COUNT_IDS);
}

export type { LeadCounts };
