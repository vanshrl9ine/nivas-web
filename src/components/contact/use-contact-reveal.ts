"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";

import type { CtaLocation } from "@/lib/analytics/events";
import { contactApi } from "@/lib/api/endpoints";
import type { UserResponse } from "@/lib/api/types";
import { useAuth } from "@/lib/auth-context";
import { markPendingReveal, signInHref, takePendingReveal } from "@/lib/contact-reveal";

import {
  publish,
  runReveal,
  sharedReveal,
  subscribe,
  surfaceState,
  type RevealState,
} from "./reveal-store";

export type { RevealState } from "./reveal-store";

export interface ContactReveal {
  /** What this surface shows: the shared reveal, plus its own verify step. */
  state: RevealState;
  /** The surface whose button started the current reveal, if any. */
  origin: CtaLocation | null;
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
 * The number lives only in this shared state: never logged, never sent to
 * analytics, and dropped when the listing's surfaces unmount.
 */
export function useContactReveal(listingId: string, ctaLocation: CtaLocation): ContactReveal {
  const { user, loading, updateUser } = useAuth();
  const router = useRouter();
  const userId = user?.id ?? null;
  const entry = useSyncExternalStore(
    useCallback((listener) => subscribe(listingId, listener), [listingId]),
    () => sharedReveal(listingId),
    () => undefined,
  );
  const state = surfaceState(entry, ctaLocation, userId);

  const set = useCallback(
    (next: RevealState) => publish(listingId, { state: next, origin: ctaLocation, userId }),
    [listingId, ctaLocation, userId],
  );

  const reveal = useCallback(
    () => runReveal(listingId, ctaLocation, userId),
    [listingId, ctaLocation, userId],
  );

  const toSignIn = useCallback(() => {
    markPendingReveal(listingId, ctaLocation);
    const here = typeof window === "undefined" ? "/" : window.location.pathname;
    router.push(signInHref(here));
  }, [listingId, ctaLocation, router]);

  const start = useCallback(() => {
    if (loading) return;
    if (!user) return toSignIn();
    if (!user.phoneVerified) return set({ status: "verify" });
    void reveal();
  }, [loading, user, toSignIn, reveal, set]);

  // Back from sign-in with "Show phone" pressed before: carry on.
  useEffect(() => {
    if (loading || !user || !takePendingReveal(listingId, ctaLocation)) return;
    if (!user.phoneVerified) set({ status: "verify" });
    else void reveal();
  }, [loading, user, listingId, ctaLocation, reveal, set]);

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

  const cancel = useCallback(() => set({ status: "idle" }), [set]);

  const origin = entry && entry.userId === userId ? entry.origin : null;
  return { state, origin, start, verified, cancel };
}

// One `GET /viewer` per viewer and listing while it is in flight: the contact
// card, the mobile bar and the report button all ask on the same render.
const viewerRequests = new Map<string, Promise<boolean>>();

export function askOwn(key: string, listingId: string): Promise<boolean> {
  let request = viewerRequests.get(key);
  if (!request) {
    request = contactApi
      .viewer(listingId)
      .then((answer) => answer.own === true)
      .finally(() => viewerRequests.delete(key));
    viewerRequests.set(key, request);
  }
  return request;
}

/** Whether the signed-in viewer is this listing's seller (`GET /viewer`); false when unknown. */
export function useOwnListing(listingId: string): boolean {
  const { user } = useAuth();
  const [own, setOwn] = useState<{ id: string; own: boolean } | null>(null);
  const userId = user?.id ?? null;

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    const key = `${userId}:${listingId}`;
    askOwn(key, listingId)
      .then((isOwn) => {
        if (!cancelled) setOwn({ id: key, own: isOwn });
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
