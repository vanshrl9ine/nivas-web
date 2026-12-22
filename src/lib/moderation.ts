/**
 * The admin moderation console (F-25): labels and the two grievance clocks.
 * Reports must be acknowledged within 24 hours and resolved within 15 days
 * (`NIVAS_REPORT_ACK_SLA`, T-21); "Overdue" is always written as a word,
 * never shown by colour alone.
 */
import { ApiError } from "@/lib/api/client";
import type { ModerationQueueItem, ModerationQueueType, TakedownReason } from "@/lib/api/types";
import { listingErrorCopy } from "@/lib/listing-field-errors";

export const QUEUE_LABELS: Record<ModerationQueueType, string> = {
  REPORTS: "Reports",
  NEW_SELLERS: "New sellers",
  AUTO_FLAGGED: "Auto-flagged",
};

export const QUEUE_DESCRIPTIONS: Record<ModerationQueueType, string> = {
  REPORTS:
    "Listings with open reports, grouped by listing. Acknowledge within 24 hours, resolve within 15 days.",
  NEW_SELLERS: "First listings from new accounts, live while they wait for a look within 24 hours.",
  AUTO_FLAGGED: "Listings the publish checks flagged, or hidden after reports from verified users.",
};

export const TAKEDOWN_REASON_LABELS: Record<TakedownReason, string> = {
  FRAUD: "Fraud or scam",
  MISLEADING: "Misleading details",
  DUPLICATE: "Duplicate listing",
  PROHIBITED_CONTENT: "Prohibited content",
  AGENT_AS_OWNER: "Agent posing as owner",
  LEGAL_REQUEST: "Legal request",
  OTHER: "Other",
};

const AUDIT_ACTION_LABELS: Record<string, string> = {
  ACKNOWLEDGE: "Acknowledged",
  TAKEDOWN: "Taken down",
  RESTORE: "Restored",
  DISMISS: "Reports dismissed",
  RELABEL: "Seller type changed",
  DEACTIVATE: "Seller deactivated",
};

export function auditActionLabel(action: string): string {
  return AUDIT_ACTION_LABELS[action] ?? action.replace(/_/g, " ").toLowerCase();
}

const FLAG_LABELS: Record<string, string> = {
  AUTO_HIDDEN: "Hidden after reports",
  DUPLICATE_PHOTOS: "Photos match another seller's",
  NEAR_DUPLICATE_TEXT: "Description matches another seller's",
  PRICE_OUTLIER: "Price far from the area's",
  CONTACT_DETAILS_IN_TEXT: "Contact details in the text",
};

export function flagLabel(code: string): string {
  return (
    FLAG_LABELS[code] ??
    code
      .replace(/_/g, " ")
      .toLowerCase()
      .replace(/^./, (c) => c.toUpperCase())
  );
}

const HOUR_MS = 3_600_000;

/** "5 minutes", "30 hours", "3 days": how long ago, in the unit a moderator thinks in. */
export function elapsed(fromIso: string, now: number): string {
  const ms = Math.max(0, now - Date.parse(fromIso));
  const hours = ms / HOUR_MS;
  if (hours < 1) {
    const minutes = Math.max(1, Math.round(ms / 60_000));
    return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  }
  if (hours < 48) {
    const whole = Math.floor(hours);
    return `${whole} hour${whole === 1 ? "" : "s"}`;
  }
  const days = Math.floor(hours / 24);
  return `${days} days`;
}

export interface Clocks {
  /** Text for the age column: "Oldest report 30 hours ago", or null. */
  age: string | null;
  overdue: boolean;
  /** "Acknowledged 2 hours ago" or "Acknowledge within 4 hours" or "… overdue by 6 hours". */
  ack: string | null;
  /** "Resolve within 12 days", or overdue. */
  resolve: string | null;
}

function until(dueIso: string, now: number): { text: string; late: boolean } {
  const ms = Date.parse(dueIso) - now;
  if (ms >= 0)
    return { text: `within ${elapsed(new Date(now - ms).toISOString(), now)}`, late: false };
  return { text: `overdue by ${elapsed(dueIso, now)}`, late: true };
}

/** Both clocks for a queue item, worded; `overdue` follows the server's flag. */
export function clocks(item: ModerationQueueItem, now: number): Clocks {
  const age = item.oldestReportAt ? `Oldest report ${elapsed(item.oldestReportAt, now)} ago` : null;
  let ack: string | null = null;
  if (item.acknowledgedAt) {
    ack = `Acknowledged ${elapsed(item.acknowledgedAt, now)} ago`;
  } else if (item.dueBy?.ack24h) {
    ack = `Acknowledge ${until(item.dueBy.ack24h, now).text}`;
  }
  const resolve = item.dueBy?.resolve15d
    ? `Resolve ${until(item.dueBy.resolve15d, now).text}`
    : null;
  const late =
    Boolean(!item.acknowledgedAt && item.dueBy?.ack24h && until(item.dueBy.ack24h, now).late) ||
    Boolean(item.dueBy?.resolve15d && until(item.dueBy.resolve15d, now).late);
  return { age, overdue: item.overdue || late, ack, resolve };
}

/** A takedown needs a reason the seller will read. */
export const MIN_TAKEDOWN_NOTE = 10;
export const MAX_MODERATION_NOTE = 1000;

/**
 * Restoring a listing, or dismissing its reports, can put it live again. The
 * API then re-runs the publish checks and may answer `409 publish_check_failed`
 * with the failed checks in `errors` (BE1). A full plan or a closed seller
 * account is listed there too (`plan_limit_reached`, `seller_disabled`), in the
 * API's own words, since ours speak to the seller. Null for any other error.
 */
export function publishCheckProblems(caught: unknown): string[] | null {
  if (!(caught instanceof ApiError) || caught.code !== "publish_check_failed") return null;
  const problems = caught.fieldErrors.map(
    (error) => listingErrorCopy(error.code, error.field) ?? error.message,
  );
  const unique = [...new Set(problems.filter(Boolean))];
  return unique.length > 0 ? unique : [caught.message];
}
