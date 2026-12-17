import { ApiError } from "@/lib/api/client";
import { REPORT_REASONS, type ReportReason } from "@/lib/api/types";

/** The seven reasons (§3.13) as a visitor reads them, in this order. */
export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  ALREADY_GONE: "It's already rented or sold",
  WRONG_PRICE: "The price is wrong",
  WRONG_PHOTOS_OR_LOCATION: "The photos or location are wrong",
  AGENT_AS_OWNER: "An agent is posing as the owner",
  FRAUD_ADVANCE_PAYMENT: "They asked for money before a visit",
  OFFENSIVE: "It's offensive or discriminatory",
  OTHER: "Something else",
};

export const REPORT_REASON_ORDER: readonly ReportReason[] = REPORT_REASONS;

export const MAX_REPORT_DETAILS = 500;

export const REPORT_THANKS = "Thanks. Our team reviews reports within 24 hours.";

/** Readable text for a refused report (§3.13). */
export function reportErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return "We couldn't send that report. Please try again.";
  if (error.status === 409 || error.code === "already_reported") {
    return "You've already reported this listing. Our team is looking at it.";
  }
  if (error.status === 429) return "You've sent a lot of reports. Please try again later.";
  if (error.status === 404) return "This listing is no longer live, so there's nothing to report.";
  return error.userMessage;
}

const REPORTER_KEY = "nivas.reporter-id";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/**
 * A random id kept in this browser, so a second report of the same listing
 * is recognised even signed out (409). It identifies nobody: it is not linked
 * to an account and never goes to analytics.
 */
export function reporterId(
  storage: Pick<Storage, "getItem" | "setItem"> | null = safeLocalStorage(),
  generate: () => string = () => crypto.randomUUID(),
): string | undefined {
  try {
    const stored = storage?.getItem(REPORTER_KEY);
    if (stored && UUID.test(stored)) return stored;
    const fresh = generate();
    storage?.setItem(REPORTER_KEY, fresh);
    return fresh;
  } catch {
    return undefined;
  }
}

function safeLocalStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}
