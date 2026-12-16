"use client";

import Link from "next/link";
import { BadgeCheck, Phone, ShieldAlert } from "lucide-react";

import { SafetyLink } from "@/components/safety-link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { SeoSeller } from "@/lib/api/types-seo";
import { useAuth } from "@/lib/auth-context";
import { REVEAL_MESSAGES, SAFETY_TIP } from "@/lib/contact-reveal";

import { contactListingParams, type ContactListing } from "./contact-listing";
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
 * (DEC-01), and the enquiry form. It never renders a phone number it did not
 * get from a reveal, so the server HTML has none. On the viewer's own listing
 * it offers management instead.
 */
export function ContactCard({ listing, seller }: ContactCardProps) {
  const noun = sellerNoun(seller);
  const own = useOwnListing(listing.id);
  const { user } = useAuth();
  const reveal = useContactReveal(listing.id, "contact_card");
  const enquiriesOnly = listing.contactPreference === "ENQUIRY_ONLY";
  const live = listing.status === "ACTIVE";

  return (
    <Card id="contact">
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
            {enquiriesOnly ? (
              <p className="text-sm text-muted-foreground" data-enquiries-only>
                This {noun} takes enquiries only, so their number isn&apos;t shown. Send a message
                below and they&apos;ll get back to you.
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
          {blocked === "own_listing" ? `${REVEAL_MESSAGES.own_listing}` : REVEAL_MESSAGES[blocked]}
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
