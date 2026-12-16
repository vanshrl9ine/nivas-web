import type { ListingType, PropertyStatus } from "@/lib/api/types";
import { formatDateTime } from "@/lib/format";

/**
 * The listing state machine, as the backend enforces it.
 *
 * Mirrored here only to decide which buttons to show: offering a transition
 * the API will refuse is a button that always fails. The API remains the
 * authority — if the two ever disagree, the user sees the API's error message,
 * not a silently wrong state.
 */
const TRANSITIONS: Record<PropertyStatus, readonly PropertyStatus[]> = {
  // No direct DRAFT -> ACTIVE: a listing goes live via review.
  DRAFT: ["PENDING_REVIEW", "ARCHIVED"],
  PENDING_REVIEW: ["ACTIVE", "DRAFT", "ARCHIVED"],
  // ACTIVE -> EXPIRED is the expiry job's move, never the owner's.
  ACTIVE: ["SOLD", "RENTED", "ARCHIVED", "DRAFT"],
  EXPIRED: ["ACTIVE", "ARCHIVED", "DRAFT"],
  SOLD: ["ARCHIVED"],
  RENTED: ["ARCHIVED"],
  ARCHIVED: [],
};

export function canTransition(from: PropertyStatus, to: PropertyStatus): boolean {
  return from === to || TRANSITIONS[from].includes(to);
}

/** Sold, rented or archived: out of circulation for good. */
export function isClosed(status: PropertyStatus): boolean {
  return status === "SOLD" || status === "RENTED" || status === "ARCHIVED";
}

/** Refresh only extends a live listing; an expired one is reposted instead. */
export function canRefresh(status: PropertyStatus): boolean {
  return status === "ACTIVE";
}

/** The backend reposts EXPIRED listings only — not sold, rented or archived ones. */
export function canRepost(status: PropertyStatus): boolean {
  return status === "EXPIRED";
}

/**
 * The closing transitions worth offering. A rental is never "sold" and a sale
 * is never "rented", even though the state machine would accept either.
 */
export function closeTargets(status: PropertyStatus, listingType: ListingType): PropertyStatus[] {
  const outcome: PropertyStatus = listingType === "RENT" ? "RENTED" : "SOLD";
  return ([outcome, "ARCHIVED"] as PropertyStatus[]).filter(
    (target) => target !== status && canTransition(status, target),
  );
}

/**
 * Why the owner took it down. Free-form on the backend (at most 32
 * characters), but a fixed list keeps "sold elsewhere" countable in analytics
 * rather than spelt five ways.
 */
export const CLOSE_REASONS: Record<
  "SOLD" | "RENTED" | "ARCHIVED",
  { value: string; label: string }[]
> = {
  SOLD: [
    { value: "SOLD_ON_NIVAS", label: "Sold to someone who found it here" },
    { value: "SOLD_ELSEWHERE", label: "Sold elsewhere" },
  ],
  RENTED: [
    { value: "RENTED_ON_NIVAS", label: "Rented to someone who found it here" },
    { value: "RENTED_ELSEWHERE", label: "Rented elsewhere" },
  ],
  ARCHIVED: [
    { value: "NO_LONGER_AVAILABLE", label: "No longer available" },
    { value: "CHANGED_MIND", label: "Decided not to sell or let" },
    { value: "DUPLICATE", label: "Duplicate listing" },
    { value: "OTHER", label: "Something else" },
  ],
};

/**
 * The status changes "Save and publish" needs, in order, or null when a
 * listing in this state cannot be published at all.
 *
 * An ACTIVE listing needs nothing — and must not be re-sent ACTIVE, which the
 * backend treats as a fresh publish (new expiry) and so would sidestep the
 * refresh cooldown.
 */
export function publishSteps(
  status: PropertyStatus,
): ("PENDING_REVIEW" | "ACTIVE" | "REPOST")[] | null {
  switch (status) {
    case "DRAFT":
      return ["PENDING_REVIEW", "ACTIVE"];
    case "PENDING_REVIEW":
      return ["ACTIVE"];
    case "EXPIRED":
      return ["REPOST"];
    case "ACTIVE":
      return [];
    default:
      return null;
  }
}

export type ExpiryTone = "ok" | "soon" | "expired";

const DAY_MS = 86_400_000;
/** Within this, the dashboard nudges the owner to refresh. */
const SOON_DAYS = 7;

/**
 * A line about when a listing drops out of search, or null when expiry does not
 * apply (drafts have never been live; closed listings are done).
 */
export function describeExpiry(
  status: PropertyStatus,
  expiresAt: string | null | undefined,
  now: Date = new Date(),
): { label: string; tone: ExpiryTone } | null {
  if (status === "EXPIRED") {
    return {
      label: expiresAt ? `Expired ${formatDateTime(expiresAt)}` : "Expired",
      tone: "expired",
    };
  }
  if (status !== "ACTIVE" || !expiresAt) return null;

  const expiry = new Date(expiresAt);
  if (Number.isNaN(expiry.getTime())) return null;

  const remaining = expiry.getTime() - now.getTime();
  if (remaining <= 0) {
    // The expiry job runs every few minutes, so this window is short.
    return { label: "Expiring now — refresh to keep it live", tone: "expired" };
  }
  const days = Math.floor(remaining / DAY_MS);
  if (days < 1) {
    return { label: "Expires within a day", tone: "soon" };
  }
  return {
    label: `Expires in ${days} day${days === 1 ? "" : "s"}`,
    tone: days <= SOON_DAYS ? "soon" : "ok",
  };
}

const ISO_INSTANT = /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?Z/;

/**
 * Rewrites the refresh-cooldown refusal for people.
 *
 * The API says "...try again after 2026-12-17T10:00:00.123456Z" — accurate, but
 * a raw UTC instant. There is no structured field to read instead, so the
 * instant is lifted out of the message; anything that does not match is shown
 * as it came.
 */
export function describeRefreshRefusal(message: string): string {
  const match = message.match(ISO_INSTANT);
  if (!match) return message;
  return `Already refreshed in the last 24 hours. You can refresh again after ${formatDateTime(match[0])}.`;
}
