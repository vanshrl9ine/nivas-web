"use client";

import Link from "next/link";
import { BadgeCheck, Phone, ShieldAlert } from "lucide-react";

import { SafetyLink } from "@/components/safety-link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { SeoSeller } from "@/lib/api/types-seo";
import { useAuth } from "@/lib/auth-context";
import {
  phoneHiddenMessage,
  phoneHiddenReason,
  REVEAL_MESSAGES,
  revealMessage,
  SAFETY_TIP,
} from "@/lib/contact-reveal";

import { CONTACT_CARD_ID, contactListingParams, type ContactListing } from "./contact-listing";
import { LeadForm } from "./lead-form";
import { RevealResult } from "./reveal-result";
import { useContactReveal, useOwnListing } from "./use-contact-reveal";
import { VerifyPhone } from "./verify-phone";

export interface ContactCardProps {
  listing: ContactListing;
  seller: SeoSeller;
}

/** "owner" or "agent": the words every contact surface uses for the seller. */
export function sellerNoun(seller: Pick<SeoSeller, "type">): "owner" | "agent" {
  return seller.type === "AGENT" ? "agent" : "owner";
}

/**
 * "Agent · Prestige Realty · RERA KA PRM/KA/RERA/1251/309/AG/180601/001234"
 * (F-30): who the agent works for and their registration, as far as given.
 */
export function agentLine(
  seller: Pick<SeoSeller, "type" | "agencyName" | "reraNumber" | "reraState">,
): string | null {
  if (seller.type !== "AGENT") return null;
  const rera = seller.reraNumber
    ? ["RERA", seller.reraState, seller.reraNumber].filter(Boolean).join(" ")
    : null;
  const parts = [seller.agencyName?.trim() || null, rera].filter(Boolean);
  return parts.length > 0 ? ["Agent", ...parts].join(" · ") : null;
}

/**
 * The contact panel on a listing page (FE2-03): who is selling (Owner or
 * Agent, "Phone verified"), "Show phone number" through the verified reveal
 * (DEC-01) when the seller's number is verified and shown (DEC-64, F-46), and
 * the enquiry form, which is the primary action otherwise. It never renders a phone number it did not
 * get from a reveal, so the server HTML has none. On the viewer's own listing
 * it offers management instead.
 */
export function ContactCard({ listing, seller }: ContactCardProps) {
  const noun = sellerNoun(seller);
  const own = useOwnListing(listing.id);
  const { user } = useAuth();
  const reveal = useContactReveal(listing.id, "contact_card");
  // No "Show phone number" for a seller who takes enquiries only (F-46) or
  // whose number isn't verified, which the API would refuse (DEC-64).
  const phoneHidden = phoneHiddenReason(listing, seller);
  const live = listing.status === "ACTIVE";

  return (
    <Card id={CONTACT_CARD_ID} className="scroll-mt-20">
      <CardHeader>
        <CardTitle className="text-base">{own ? "Your listing" : `Contact the ${noun}`}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1 rounded-md bg-muted/50 p-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{seller.displayName}</span>
            <Badge variant="secondary">{noun === "agent" ? "Agent" : "Owner"}</Badge>
            {seller.phoneVerified && (
              <span className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400">
                <BadgeCheck className="size-3.5" aria-hidden />
                Phone verified
              </span>
            )}
          </div>
          {noun === "agent" && agentLine(seller) && (
            <div className="text-muted-foreground" data-agent-line>
              {agentLine(seller)}
            </div>
          )}
        </div>

        {own ? (
          <div className="flex flex-col gap-2">
            <Button asChild className="h-11">
              <Link href={`/dashboard/listings/${listing.id}`}>Manage this listing</Link>
            </Button>
            <Button asChild variant="outline" className="h-11">
              <Link href={`/dashboard/leads?propertyId=${listing.id}`}>See its enquiries</Link>
            </Button>
          </div>
        ) : !live ? (
          <p className="text-sm text-muted-foreground">{REVEAL_MESSAGES.gone}</p>
        ) : (
          <>
            {phoneHidden ? (
              <p
                className="text-sm text-muted-foreground"
                data-enquiries-only={phoneHidden === "enquiries_only" ? "" : undefined}
                data-unverified-seller={phoneHidden === "unverified" ? "" : undefined}
              >
                {phoneHiddenMessage(phoneHidden, noun)}
              </p>
            ) : (
              <RevealArea
                reveal={reveal}
                initialPhone={user?.phone}
                idPrefix="card-verify"
                noun={noun}
              />
            )}
            <LeadForm
              propertyId={listing.id}
              ctaLocation="contact_card"
              sellerNoun={noun}
              listing={contactListingParams(listing)}
            />
          </>
        )}

        <p className="flex gap-2 text-xs text-muted-foreground">
          <ShieldAlert className="size-4 shrink-0" aria-hidden />
          <span>
            {SAFETY_TIP} <SafetyLink from="contact_card" />
          </span>
        </p>
      </CardContent>
    </Card>
  );
}

/** The "Show phone number" button and what follows it; shared with the mobile bar's sheet. */
export function RevealArea({
  reveal,
  initialPhone,
  idPrefix,
  noun,
}: {
  reveal: ReturnType<typeof useContactReveal>;
  initialPhone?: string | null;
  idPrefix: string;
  noun: "owner" | "agent";
}) {
  const { state } = reveal;
  if (state.status === "revealed") return <RevealResult result={state.result} />;
  if (state.status === "verify") {
    return (
      <VerifyPhone
        initialPhone={initialPhone}
        onVerified={reveal.verified}
        onCancel={reveal.cancel}
        idPrefix={idPrefix}
      />
    );
  }
  const blocked = state.status === "blocked" && state.block !== "sign_in" ? state.block : null;
  return (
    <div className="space-y-2">
      {blocked !== "enquiries_only" && blocked !== "gone" && (
        <Button
          type="button"
          className="h-11 w-full"
          onClick={reveal.start}
          disabled={state.status === "loading" || blocked === "rate_limited"}
        >
          <Phone aria-hidden />
          {state.status === "loading" ? "Getting the number…" : "Show phone number"}
        </Button>
      )}
      {blocked && (
        <p role="status" className="text-sm text-muted-foreground">
          {revealMessage(blocked, noun)}
        </p>
      )}
      {!blocked && state.status === "idle" && (
        <p className="text-xs text-muted-foreground">
          Free for signed-in users with a verified mobile number. The {noun} sees that you asked.
        </p>
      )}
    </div>
  );
}
