/**
 * Verified enquiries (F-28): the token an enquiry with a code earns, kept in
 * this browser for 30 days so the next enquiry from the same number needs no
 * code. The token is opaque (a signed phone hash); the number itself is never
 * stored.
 */
import { ApiError } from "@/lib/api/client";

const KEY = "nivas.leadVerification";
const LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;

interface Stored {
  token: string;
  expiresAt: number;
}

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null; // Storage blocked: every enquiry asks for a code, which still works.
  }
}

export const leadVerification = {
  get(now = Date.now()): string | null {
    const raw = storage()?.getItem(KEY);
    if (!raw) return null;
    try {
      const stored = JSON.parse(raw) as Stored;
      if (typeof stored.token === "string" && stored.expiresAt > now) return stored.token;
    } catch {
      // Unreadable: treat as absent.
    }
    storage()?.removeItem(KEY);
    return null;
  },

  set(token: string, now = Date.now()): void {
    const value: Stored = { token, expiresAt: now + LIFETIME_MS };
    try {
      storage()?.setItem(KEY, JSON.stringify(value));
    } catch {
      // Full or blocked: the next enquiry asks for a code again.
    }
  },

  clear(): void {
    storage()?.removeItem(KEY);
  },
};

/** What to say when asking for or checking an enquiry code failed. */
export function leadCodeMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return "Something went wrong. Please try again.";
  if (error.code === "sms_unavailable" || error.status === 503) {
    return "We can't send a code by text right now, so the enquiry can't be verified yet. Try again in a few minutes.";
  }
  if (error.code === "invalid_code") {
    return "That code didn't match. Check the latest message and try again.";
  }
  if (error.status === 429) return "Too many codes requested. Try again in a little while.";
  return error.userMessage;
}
