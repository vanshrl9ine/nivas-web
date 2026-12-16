"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { CheckCircle2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { track, type ListingParams } from "@/lib/analytics";
import type { CtaLocation } from "@/lib/analytics/events";
import { ApiError } from "@/lib/api/client";
import { leadApi } from "@/lib/api/endpoints";
import { useAuth } from "@/lib/auth-context";
import { indianMobileE164 } from "@/lib/contact-reveal";
import { takePromotionToken } from "@/lib/placements/attribution";

/**
 * Fields hold `null` until the user types in them.
 *
 * That distinction is what lets a signed-in user's details act as a default
 * without copying them into state — deriving the displayed value at render time
 * avoids an effect that writes state, and means clearing a prefilled field stays
 * cleared instead of being refilled on the next render.
 */
interface Draft {
  name: string | null;
  email: string | null;
  phone: string | null;
  message: string | null;
}

const DEFAULT_MESSAGE = "I'd like to know more about this property.";

/** The national part of a stored number, for the field after the fixed "+91". */
function nationalPart(phone: string | null | undefined): string {
  if (!phone) return "";
  return phone.replace(/^\+91/, "");
}

type Sent = { deduplicated: boolean };

export function LeadForm({
  propertyId,
  listing,
  ctaLocation = "contact_card",
  sellerNoun = "owner",
  idPrefix = "lead",
}: {
  propertyId: string;
  /** Analytics context for the enquiry; just the id when absent. */
  listing?: ListingParams;
  /** Where the form sits, for `generate_lead.cta_location`. */
  ctaLocation?: CtaLocation;
  /** "owner" or "agent", for the copy. */
  sellerNoun?: "owner" | "agent";
  /** Keeps field ids unique when the card and the mobile sheet both render a form. */
  idPrefix?: string;
}) {
  const { user } = useAuth();
  const [sent, setSent] = useState<Sent | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>({
    name: null,
    email: null,
    phone: null,
    message: null,
  });

  /**
   * One key per form, generated on first submit and then reused.
   *
   * That is what makes a double-submitted enquiry safe: both requests carry the
   * same key, the backend's partial unique index rejects the second, and the
   * service returns the lead the first one created. Generating it per click
   * would defeat the mechanism entirely. It is created in the event handler
   * rather than during render because `randomUUID` is impure.
   */
  const idempotencyKeyRef = useRef<string | null>(null);

  const name = draft.name ?? user?.fullName ?? "";
  const email = draft.email ?? user?.email ?? "";
  const phone = draft.phone ?? nationalPart(user?.phone);
  const message = draft.message ?? DEFAULT_MESSAGE;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const e164 = indianMobileE164(phone);
    if (!e164) {
      setError("Enter a 10-digit mobile number.");
      return;
    }
    idempotencyKeyRef.current ??= `${propertyId}-${crypto.randomUUID()}`;
    const promotionToken = takePromotionToken(propertyId);

    setSending(true);
    setError(null);
    try {
      const accepted = await leadApi.create(
        propertyId,
        {
          name: name.trim(),
          email: email.trim(),
          phone: e164,
          message: message.trim() || null,
          source: "WEB",
          ...(promotionToken ? { promotionToken } : {}),
        },
        idempotencyKeyRef.current,
      );
      setSent({ deduplicated: accepted?.deduplicated === true });
      track("generate_lead", {
        ...(listing ?? { listing_id: propertyId }),
        lead_source: "listing_page",
        cta_location: ctaLocation,
        phone_verified: user?.phoneVerified === true && user.phone === e164,
      });
    } catch (caught) {
      // The backend allows five enquiries an hour per caller, and reports how
      // long to wait in the Retry-After header.
      setError(caught instanceof ApiError ? caught.userMessage : "Could not send that enquiry.");
    } finally {
      setSending(false);
    }
  }

  if (sent) {
    return (
      <div
        role="status"
        className="flex flex-col items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-6 text-center dark:border-emerald-900 dark:bg-emerald-950"
      >
        <CheckCircle2 className="size-8 text-emerald-600" aria-hidden />
        <p className="font-medium">{sent.deduplicated ? "Message added" : "Enquiry sent"}</p>
        <p className="text-sm text-muted-foreground">
          {sent.deduplicated
            ? `You'd already enquired about this home, so we added this message to that enquiry. The ${sellerNoun} will get back to you.`
            : `The ${sellerNoun} has your details and will get back to you.`}
        </p>
        <p className="text-xs text-muted-foreground">
          Never pay a token or deposit before you&apos;ve visited the home.{" "}
          <Link href="/safety" className="underline underline-offset-4">
            Safety tips
          </Link>
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-3" aria-label={`Send the ${sellerNoun} a message`}>
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-name`}>Your name</Label>
        <Input
          id={`${idPrefix}-name`}
          required
          maxLength={120}
          autoComplete="name"
          value={name}
          onChange={(event) => setDraft({ ...draft, name: event.target.value })}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-email`}>Email</Label>
        <Input
          id={`${idPrefix}-email`}
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(event) => setDraft({ ...draft, email: event.target.value })}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-phone`}>Mobile number</Label>
        <div className="flex items-stretch">
          <span className="inline-flex items-center rounded-l-md border border-r-0 bg-muted px-3 text-sm">
            +91
          </span>
          <Input
            id={`${idPrefix}-phone`}
            required
            inputMode="numeric"
            autoComplete="tel-national"
            // A pattern, not a real number: it belongs to nobody.
            placeholder="98765 43210"
            className="rounded-l-none"
            value={phone}
            onChange={(event) => setDraft({ ...draft, phone: event.target.value })}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-message`}>Message</Label>
        <Textarea
          id={`${idPrefix}-message`}
          rows={3}
          maxLength={1000}
          value={message}
          onChange={(event) => setDraft({ ...draft, message: event.target.value })}
        />
      </div>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <Button type="submit" className="h-11 w-full" disabled={sending}>
        {sending ? "Sending…" : `Contact the ${sellerNoun}`}
      </Button>

      <p className="text-center text-xs text-muted-foreground">
        No account needed. We share your name, email and number only with this {sellerNoun}, as our{" "}
        <Link href="/privacy" className="underline underline-offset-4">
          privacy policy
        </Link>{" "}
        explains.
      </p>
    </form>
  );
}
