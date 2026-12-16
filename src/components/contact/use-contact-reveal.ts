"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { track } from "@/lib/analytics";
import type { CtaLocation } from "@/lib/analytics/events";
import { contactApi } from "@/lib/api/endpoints";
import type { ContactRevealResponse, UserResponse } from "@/lib/api/types";
import { useAuth } from "@/lib/auth-context";
import {
  markPendingReveal,
  revealBlock,
  signInHref,
  takePendingReveal,
  type RevealBlock,
} from "@/lib/contact-reveal";
import { takePromotionToken } from "@/lib/placements/attribution";

export type RevealState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "verify" }
  | { status: "revealed"; result: ContactRevealResponse }
  | { status: "blocked"; block: RevealBlock };

export interface ContactReveal {
  state: RevealState;
  /** "Show phone number": sign in, verify, or reveal, whichever is next. */
  start: () => void;
  /** The inline verification succeeded: store the account and reveal. */
  verified: (user: UserResponse) => void;
  /** Leave the verification step. */
  cancel: () => void;
}

/**
 * The reveal flow shared by the contact card and the mobile bar (DEC-01):
 * - anonymous: remember the intent, sign in, come back and continue;
 * - signed in without a verified phone: verify inline (`/auth/me/phone/*`);
 * - then `POST /contact-reveal` with the promoted-click token when there is one.
 * The number lives only in this state: never logged, never sent to analytics.
 */
export function useContactReveal(listingId: string, ctaLocation: CtaLocation): ContactReveal {
  const { user, loading, updateUser } = useAuth();
  const router = useRouter();
  const [state, setState] = useState<RevealState>({ status: "idle" });
  const inFlight = useRef(false);

  const reveal = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setState({ status: "loading" });
    const promotionToken = takePromotionToken(listingId);
    try {
      const result = await contactApi.reveal(listingId, promotionToken ? { promotionToken } : {});
      setState({ status: "revealed", result });
      track("contact_reveal", {
        listing_id: listingId,
        cta_location: ctaLocation,
        promotion: Boolean(promotionToken),
      });
    } catch (error) {
      const block = revealBlock(error);
      setState(block === "verify_phone" ? { status: "verify" } : { status: "blocked", block });
    } finally {
      inFlight.current = false;
    }
  }, [listingId, ctaLocation]);

  const toSignIn = useCallback(() => {
    markPendingReveal(listingId, ctaLocation);
    const here = typeof window === "undefined" ? "/" : window.location.pathname;
    router.push(signInHref(here));
  }, [listingId, ctaLocation, router]);

  const start = useCallback(() => {
    if (loading) return;
    if (!user) return toSignIn();
    if (!user.phoneVerified) return setState({ status: "verify" });
    void reveal();
  }, [loading, user, toSignIn, reveal]);

  // Back from sign-in with "Show phone" pressed before: carry on.
  useEffect(() => {
    if (loading || !user || !takePendingReveal(listingId, ctaLocation)) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- continuing a flow the visitor started
    if (!user.phoneVerified) setState({ status: "verify" });
    else void reveal();
  }, [loading, user, listingId, ctaLocation, reveal]);

  // A session that expired mid-flow sends the visitor to sign in.
  useEffect(() => {
    if (state.status === "blocked" && state.block === "sign_in") toSignIn();
  }, [state, toSignIn]);

  const verified = useCallback(
    (next: UserResponse) => {
      updateUser(next);
      void reveal();
    },
    [updateUser, reveal],
  );

  const cancel = useCallback(() => setState({ status: "idle" }), []);

  return { state, start, verified, cancel };
}

/** Whether the signed-in viewer is this listing's seller (`GET /viewer`); false when unknown. */
export function useOwnListing(listingId: string): boolean {
  const { user } = useAuth();
  const [own, setOwn] = useState<{ id: string; own: boolean } | null>(null);
  const userId = user?.id ?? null;

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    contactApi
      .viewer(listingId)
      .then((answer) => {
        if (!cancelled) setOwn({ id: `${userId}:${listingId}`, own: answer.own === true });
      })
      .catch(() => {
        // Unknown: show the contact buttons; the reveal answers 409 own_listing anyway.
      });
    return () => {
      cancelled = true;
    };
  }, [userId, listingId]);

  return userId !== null && own?.id === `${userId}:${listingId}` && own.own;
}
