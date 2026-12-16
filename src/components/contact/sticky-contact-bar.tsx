"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Flag, MoreHorizontal, Phone } from "lucide-react";

import { OpenLinkButton } from "@/components/contact/open-link-button";
import { ReportListingDialog } from "@/components/report/report-listing-button";
import { ShareButton } from "@/components/share/share-button";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import type { SeoListingDetail } from "@/lib/api/types-seo";
import { useAuth } from "@/lib/auth-context";
import { phoneHiddenReason } from "@/lib/contact-reveal";
import { formatPrice } from "@/lib/format";
import { absoluteUrl, listingPath } from "@/lib/seo/urls";

import { RevealArea, sellerNoun } from "./contact-card";
import { CONTACT_CARD_ID, contactListingParams, type ContactListing } from "./contact-listing";
import { LeadForm } from "./lead-form";
import { useContactReveal, useOwnListing, type RevealState } from "./use-contact-reveal";

/** The detail fields the bar reads: the contact slice plus the seller and the URL slug. */
export type StickyBarListing = ContactListing & Pick<SeoListingDetail, "seller" | "slug">;

export interface StickyContactBarProps {
  listing: StickyBarListing;
}

/** The element the bar gives way to: the contact card's `id`. */
export { CONTACT_CARD_ID };

/** "₹45,000" and "/month", or "₹1.54 Cr" alone, so the unit can sit on its own line. */
export function barPrice(listing: Pick<ContactListing, "price" | "listingType">): {
  amount: string;
  unit: string | null;
} {
  return {
    amount: formatPrice(listing.price),
    unit: listing.listingType === "RENT" ? "/month" : null,
  };
}

/**
 * Reveal states worth a sheet: the number, the verify step, or why not, and
 * only for a reveal the bar's own button started. A number revealed in the
 * contact card turns the bar's button into "Call" without opening anything.
 */
export function needsSheet(state: RevealState, origin: string | null): boolean {
  if (origin !== "sticky_bar") return false;
  if (state.status === "revealed" || state.status === "verify") return true;
  return state.status === "blocked" && state.block !== "sign_in";
}

/**
 * The mobile contact bar (< 768 px, F-15, FE2-04): price, "Show phone" (the
 * same verified reveal as the card, DEC-01, and the same state: W1-FE2-5) and
 * "Enquire" (the lead form in a bottom sheet; the primary action when there
 * is no number to show, DEC-64), with Share and Report in an overflow menu.
 *
 * It is in the server HTML so it is visible at `load` (T-14); being fixed,
 * it shifts nothing, and an in-flow spacer of the same height keeps the end
 * of the page reachable above it. It slides away while the contact card is
 * on screen, sits above the iPhone home indicator, and lifts the cookie
 * banner above itself (`data-sticky-contact-bar`). It never holds a number
 * until a reveal returns one.
 */
export function StickyContactBar({ listing }: StickyContactBarProps) {
  const own = useOwnListing(listing.id);
  const { user } = useAuth();
  const reveal = useContactReveal(listing.id, "sticky_bar");
  const cardVisible = useElementVisible(CONTACT_CARD_ID);
  const [enquireOpen, setEnquireOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  // The report dialog opens from a menu item that is gone when it closes:
  // focus goes back to the menu's button instead (UAT-213).
  const moreButton = useRef<HTMLButtonElement>(null);
  // The reveal state the visitor closed the sheet on; a new state reopens it.
  const [dismissed, setDismissed] = useState<RevealState | null>(null);

  if (listing.status !== "ACTIVE") return null;

  const noun = sellerNoun(listing.seller);
  // Same up-front decision as the card (DEC-64, F-46): no "Show phone" for a
  // seller who takes enquiries only or whose number isn't verified.
  const phoneHidden = phoneHiddenReason(listing, listing.seller) !== null;
  const { amount, unit } = barPrice(listing);
  const phoneOpen = needsSheet(reveal.state, reveal.origin) && dismissed !== reveal.state;
  const revealed = reveal.state.status === "revealed" ? reveal.state.result : null;
  const hidden = cardVisible && !phoneOpen && !enquireOpen && !moreOpen && !reportOpen;

  return (
    <>
      <div aria-hidden className="h-[calc(4.75rem+env(safe-area-inset-bottom))] md:hidden" />
      <div
        role="region"
        aria-label={`Contact the ${noun}`}
        data-sticky-contact-bar={hidden ? "hidden" : "shown"}
        inert={hidden}
        className={`fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] shadow-[0_-2px_8px_rgba(0,0,0,0.06)] backdrop-blur transition-transform duration-200 md:hidden ${
          hidden ? "translate-y-full" : "translate-y-0"
        }`}
      >
        <div className="mx-auto flex max-w-3xl items-center gap-2">
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate text-base font-semibold">{amount}</div>
            {unit && <div className="text-xs text-muted-foreground">{unit}</div>}
          </div>

          {own ? (
            <Button asChild className="h-11 px-4">
              <Link href={`/dashboard/listings/${listing.id}`}>Manage</Link>
            </Button>
          ) : (
            <>
              {!phoneHidden &&
                (revealed ? (
                  <OpenLinkButton action="call" url={`tel:${revealed.phone}`} className="h-11 px-3">
                    <Phone aria-hidden />
                    Call
                  </OpenLinkButton>
                ) : (
                  <Button
                    type="button"
                    className="h-11 px-3"
                    onClick={() => {
                      setDismissed(null);
                      reveal.start();
                    }}
                    disabled={reveal.state.status === "loading"}
                  >
                    <Phone aria-hidden />
                    {reveal.state.status === "loading" ? "Getting…" : "Show phone"}
                  </Button>
                ))}
              <Button
                type="button"
                variant={phoneHidden ? "default" : "outline"}
                className="h-11 px-3"
                onClick={() => setEnquireOpen(true)}
              >
                Enquire
              </Button>
            </>
          )}

          <Popover open={moreOpen} onOpenChange={setMoreOpen}>
            <PopoverTrigger asChild>
              <Button
                ref={moreButton}
                type="button"
                variant="ghost"
                size="icon"
                className="size-11 shrink-0"
                aria-label="More options"
              >
                <MoreHorizontal aria-hidden />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" side="top" className="flex w-56 flex-col gap-1 p-2">
              <ShareButton
                url={absoluteUrl(listingPath(listing))}
                title={listing.title}
                contentType="listing"
                itemId={listing.id}
              />
              {/* The dialog lives outside the menu, so closing the menu keeps it. */}
              {!own && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-11 justify-start text-muted-foreground"
                  onClick={() => {
                    setMoreOpen(false);
                    setReportOpen(true);
                  }}
                >
                  <Flag aria-hidden />
                  Report this listing
                </Button>
              )}
            </PopoverContent>
          </Popover>
        </div>
      </div>

      {!own && (
        <>
          <Sheet
            open={phoneOpen}
            onOpenChange={(open) => {
              if (!open) setDismissed(reveal.state);
            }}
          >
            <SheetContent
              side="bottom"
              className="max-h-[90dvh] overflow-y-auto pb-[env(safe-area-inset-bottom)]"
            >
              <SheetHeader>
                <SheetTitle>Contact the {noun}</SheetTitle>
                <SheetDescription>{listing.seller.displayName}</SheetDescription>
              </SheetHeader>
              <div className="px-4 pb-4">
                <RevealArea
                  reveal={reveal}
                  initialPhone={user?.phone}
                  idPrefix="bar-verify"
                  noun={noun}
                />
              </div>
            </SheetContent>
          </Sheet>

          <Sheet open={enquireOpen} onOpenChange={setEnquireOpen}>
            <SheetContent
              side="bottom"
              className="max-h-[90dvh] overflow-y-auto pb-[env(safe-area-inset-bottom)]"
            >
              <SheetHeader>
                <SheetTitle>Send the {noun} a message</SheetTitle>
                <SheetDescription>{listing.title}</SheetDescription>
              </SheetHeader>
              <div className="px-4 pb-4">
                <LeadForm
                  propertyId={listing.id}
                  ctaLocation="sticky_bar"
                  sellerNoun={noun}
                  idPrefix="bar-lead"
                  listing={contactListingParams(listing)}
                />
              </div>
            </SheetContent>
          </Sheet>
        </>
      )}

      <ReportListingDialog
        listingId={listing.id}
        open={reportOpen}
        onOpenChange={setReportOpen}
        returnFocusTo={moreButton}
      />
    </>
  );
}

/** Whether the element with this id is at least partly on screen; false when unknown. */
function useElementVisible(id: string): boolean {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const element = document.getElementById(id);
    if (!element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {
      threshold: 0.1,
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [id]);
  return visible;
}
