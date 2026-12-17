/**
 * The rules of "Show phone number" (FE2-03, DEC-01) as plain functions, so
 * the contact card and the mobile bar behave the same and are tested without
 * a DOM: what each reveal error means for the visitor, the copy we show, the
 * Indian mobile format the forms take, and the "continue after sign-in" flag.
 */

import type { CtaLocation } from "@/lib/analytics/events";
import { ApiError } from "@/lib/api/client";

export type RevealBlock =
  /** Not signed in (or the session died): sign in, then continue. */
  | "sign_in"
  /** Signed in without a verified phone: verify it inline, then continue. */
  | "verify_phone"
  /** The seller takes enquiries only (F-46): offer the form. */
  | "enquiries_only"
  /** Not live any more. */
  | "gone"
  /** The viewer's own listing: offer management. */
  | "own_listing"
  | "rate_limited"
  | "unavailable"
  | "error";

/** What a failed reveal means, from the API's stable `code` and status (§3.5). */
export function revealBlock(error: unknown): RevealBlock {
  if (!(error instanceof ApiError)) return "error";
  if (error.status === 401 || error.code === "unauthenticated" || error.isSessionExpired)
    return "sign_in";
  if (error.code === "phone_verification_required") return "verify_phone";
  if (error.code === "seller_enquiries_only") return "enquiries_only";
  if (error.status === 404 || error.code === "listing_not_found") return "gone";
  if (error.code === "own_listing") return "own_listing";
  if (error.status === 429) return "rate_limited";
  if (error.status === 503) return "unavailable";
  return "error";
}

/** The copy for each block (UAT-012, UAT-014, UAT-138). */
export const REVEAL_MESSAGES: Record<RevealBlock, string> = {
  sign_in: "Sign in to see the phone number.",
  verify_phone: "Verify your mobile number to see the seller's number.",
  // Neutral (DEC-64): a 403 the page did not expect, e.g. a number unverified since it loaded.
  enquiries_only:
    "This {noun}'s number isn't available. Send a message below and they'll get back to you.",
  gone: "This home is no longer available.",
  own_listing: "This is your listing.",
  rate_limited: "You've seen a lot of numbers today. Try again later.",
  unavailable: "We couldn't show the number right now. Try again in a few minutes.",
  error: "Something went wrong. Please try again.",
};

/** A block's copy for a seller who is an "owner" or an "agent". */
export function revealMessage(block: RevealBlock, noun: "owner" | "agent"): string {
  return REVEAL_MESSAGES[block].replace("{noun}", noun);
}

/**
 * Why there is no "Show phone number" up front (DEC-64, F-46): the seller
 * takes enquiries only, or their number is not OTP-verified, which the API
 * would refuse to show. Null when the button is offered.
 */
export function phoneHiddenReason(
  listing: { contactPreference?: string | null },
  seller: { phoneVerified: boolean },
): "enquiries_only" | "unverified" | null {
  if (listing.contactPreference === "ENQUIRY_ONLY") return "enquiries_only";
  if (!seller.phoneVerified) return "unverified";
  return null;
}

/** The copy that replaces the button, by reason. */
export function phoneHiddenMessage(
  reason: "enquiries_only" | "unverified",
  noun: "owner" | "agent",
): string {
  return reason === "enquiries_only"
    ? `This ${noun} takes enquiries only, so their number isn't shown. Send a message below and they'll get back to you.`
    : `This ${noun} hasn't verified their number yet, so it isn't shown. Send a message below and they'll get back to you.`;
}

/** When no code could be sent (`503 sms_unavailable`). */
export const SMS_UNAVAILABLE_MESSAGE =
  "We couldn't send a code right now. Try again in a few minutes or sign in with email.";

/** The safety line shown wherever a seller can be contacted (T-22). */
export const SAFETY_TIP =
  "Never pay a token or deposit before you have visited the home and checked the papers.";

/** Copy for the errors of the phone-verification step (§3.7). */
export function verifyPhoneMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return "Something went wrong. Please try again.";
  switch (error.code) {
    case "sms_unavailable":
      return SMS_UNAVAILABLE_MESSAGE;
    case "phone_in_use":
      return "That number belongs to another account. Sign in with it, or use a different number.";
    case "invalid_code":
      return "That code didn't match. Check the latest message and try again.";
    default:
      if (error.status === 429) return "Too many codes requested. Try again in a little while.";
      if (error.status === 503) return SMS_UNAVAILABLE_MESSAGE;
      return error.userMessage;
  }
}

/**
 * The hint in every mobile number field (PM-SEEKER-07, UAT-015): words, never
 * a number that looks real and could belong to someone.
 */
export const MOBILE_PLACEHOLDER = "10-digit mobile number";

/**
 * An Indian mobile typed into a field with a fixed "+91" prefix, as E.164
 * (`+919876543210`), or null. Spaces, dashes, a leading 0 and a typed +91 or
 * 91 are tolerated.
 */
export function indianMobileE164(input: string): string | null {
  let digits = input.replace(/[\s().-]/g, "");
  if (digits.startsWith("+91")) digits = digits.slice(3);
  else if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? `+91${digits}` : null;
}

// -- continue the reveal after sign-in ------------------------------------------

const PENDING_KEY = "nivas.pending-reveal";
const PENDING_TTL_MS = 15 * 60 * 1000;

function session(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

/**
 * Before sending an anonymous visitor to sign in from "Show phone". The
 * surface they pressed it on (card or mobile bar) is kept so the same one
 * carries on when they come back.
 */
export function markPendingReveal(
  listingId: string,
  from: CtaLocation = "contact_card",
  now = Date.now(),
): void {
  try {
    session()?.setItem(PENDING_KEY, JSON.stringify({ listingId, from, at: now }));
  } catch {
    // Storage blocked: they press the button again after signing in.
  }
}

/**
 * True (once) when the visitor came back from sign-in to see this listing's
 * number from this surface.
 */
export function takePendingReveal(
  listingId: string,
  from: CtaLocation = "contact_card",
  now = Date.now(),
): boolean {
  const store = session();
  if (!store) return false;
  try {
    const raw = store.getItem(PENDING_KEY);
    if (!raw) return false;
    const pending = JSON.parse(raw) as { listingId?: unknown; from?: unknown; at?: unknown };
    if (pending.listingId !== listingId || (pending.from ?? "contact_card") !== from) return false;
    store.removeItem(PENDING_KEY);
    return (
      typeof pending.at === "number" && now - pending.at >= 0 && now - pending.at < PENDING_TTL_MS
    );
  } catch {
    return false;
  }
}

/** The sign-in URL that brings the visitor back to `returnTo`. */
export function signInHref(returnTo: string): string {
  return `/login?next=${encodeURIComponent(returnTo)}`;
}
