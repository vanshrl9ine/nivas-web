/**
 * One contact reveal per listing, shared by every surface that shows it: the
 * contact card and the mobile bar (review W1-FE2-5). A number revealed in the
 * card turns the bar's "Show phone" into "Call", and neither surface can send
 * a second `POST /contact-reveal` or a second `contact_reveal` conversion.
 *
 * Plain module state, not React: `useContactReveal` reads it through
 * `useSyncExternalStore`. Kept only while a surface for the listing is
 * mounted, and only for the account that revealed it. The number is never
 * logged or sent to analytics.
 */

import { track } from "@/lib/analytics";
import type { CtaLocation } from "@/lib/analytics/events";
import { contactApi } from "@/lib/api/endpoints";
import type { ContactRevealResponse } from "@/lib/api/types";
import { revealBlock, type RevealBlock } from "@/lib/contact-reveal";
import { takePromotionToken } from "@/lib/placements/attribution";

export type RevealState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "verify" }
  | { status: "revealed"; result: ContactRevealResponse }
  | { status: "blocked"; block: RevealBlock };

export interface SharedReveal {
  state: RevealState;
  /** The surface whose button started it: only that one shows the verify step or opens a sheet. */
  origin: CtaLocation;
  /** The account it belongs to; another account (or signing out) sees nothing. */
  userId: string | null;
}

const shared = new Map<string, SharedReveal>();
const listeners = new Map<string, Set<() => void>>();
const inFlight = new Set<string>();

export const IDLE: RevealState = { status: "idle" };

export function sharedReveal(listingId: string): SharedReveal | undefined {
  return shared.get(listingId);
}

export function publish(listingId: string, next: SharedReveal | null): void {
  if (next) shared.set(listingId, next);
  else shared.delete(listingId);
  listeners.get(listingId)?.forEach((listener) => listener());
}

export function subscribe(listingId: string, listener: () => void): () => void {
  const set = listeners.get(listingId) ?? new Set();
  set.add(listener);
  listeners.set(listingId, set);
  return () => {
    set.delete(listener);
    if (set.size > 0) return;
    // The last surface for this listing has gone: forget the number.
    listeners.delete(listingId);
    shared.delete(listingId);
  };
}

/** What the surface at `ctaLocation` shows of the shared reveal, for `userId`. */
export function surfaceState(
  entry: SharedReveal | undefined,
  ctaLocation: CtaLocation,
  userId: string | null,
): RevealState {
  if (!entry || entry.userId !== userId) return IDLE;
  const own = entry.origin === ctaLocation;
  // The verify step and a sign-in redirect belong to the surface that asked.
  if (entry.state.status === "verify" && !own) return IDLE;
  if (entry.state.status === "blocked" && entry.state.block === "sign_in" && !own) return IDLE;
  return entry.state;
}

/**
 * `POST /contact-reveal` for the listing, once: a request already on its way,
 * or a number this account already has, is not asked for again, whichever
 * surface asks. Reports `contact_reveal` on success, with the surface that
 * asked as `cta_location`.
 */
export async function runReveal(
  listingId: string,
  ctaLocation: CtaLocation,
  userId: string | null,
): Promise<void> {
  if (inFlight.has(listingId)) return;
  const current = shared.get(listingId);
  if (current?.state.status === "revealed" && current.userId === userId) return;
  inFlight.add(listingId);
  const set = (state: RevealState) => publish(listingId, { state, origin: ctaLocation, userId });
  set({ status: "loading" });
  const promotionToken = takePromotionToken(listingId);
  try {
    const result = await contactApi.reveal(listingId, promotionToken ? { promotionToken } : {});
    set({ status: "revealed", result });
    track("contact_reveal", {
      listing_id: listingId,
      cta_location: ctaLocation,
      promotion: Boolean(promotionToken),
    });
  } catch (error) {
    const block = revealBlock(error);
    set(block === "verify_phone" ? { status: "verify" } : { status: "blocked", block });
  } finally {
    inFlight.delete(listingId);
  }
}

/** Test hook: forget every shared reveal. */
export function resetSharedReveals(): void {
  shared.clear();
  listeners.clear();
  inFlight.clear();
}
