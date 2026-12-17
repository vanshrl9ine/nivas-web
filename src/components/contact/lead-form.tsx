"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CheckCircle2 } from "lucide-react";

import { SafetyLink } from "@/components/safety-link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { track, type ListingParams } from "@/lib/analytics";
import type { CtaLocation } from "@/lib/analytics/events";
import { ApiError } from "@/lib/api/client";
import { leadApi } from "@/lib/api/endpoints";
import { useAuth } from "@/lib/auth-context";
import { indianMobileE164, MOBILE_PLACEHOLDER } from "@/lib/contact-reveal";
import { leadCodeMessage, leadVerification } from "@/lib/lead-verification";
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

/** The code step of a verified enquiry (F-28): where the code went and when it may be re-sent. */
interface CodeStep {
  phone: string;
  resendAt: number;
}

/** Re-read the clock for the resend countdown (outside render: Date.now is impure). */
const clock = () => Date.now();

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
  // Set once the server asked for a code (400 otp_required).
  const [codeStep, setCodeStep] = useState<CodeStep | null>(null);
  const [code, setCode] = useState("");
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!codeStep) return;
    const timer = window.setInterval(() => setNow(clock()), 1000);
    return () => window.clearInterval(timer);
  }, [codeStep]);
  const resendIn = codeStep ? Math.max(0, Math.ceil((codeStep.resendAt - now) / 1000)) : 0;

  /** Asks for a code to the number; false when it could not be sent. */
  async function sendCode(e164: string): Promise<boolean> {
    try {
      const sentCode = await leadApi.requestOtp(propertyId, e164);
      const at = clock();
      setNow(at);
      setCodeStep({ phone: e164, resendAt: at + (sentCode?.resendAfterSeconds ?? 30) * 1000 });
      setCode("");
      track("otp_requested", { purpose: "lead_contact" });
      return true;
    } catch (caught) {
      setError(leadCodeMessage(caught));
      if (caught instanceof ApiError && caught.code === "sms_unavailable") {
        track("otp_requested", { purpose: "lead_contact", reason: "sms_unavailable" });
      }
      return false;
    }
  }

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
    // A changed number needs its own code.
    const otpCode = codeStep && codeStep.phone === e164 ? code.trim() : undefined;
    if (codeStep && codeStep.phone === e164 && !/^\d{4,8}$/.test(otpCode ?? "")) {
      setError("Enter the code from the text message.");
      return;
    }
    const verificationToken = otpCode ? undefined : (leadVerification.get() ?? undefined);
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
          ...(otpCode ? { otpCode } : {}),
          ...(verificationToken ? { verificationToken } : {}),
        },
        idempotencyKeyRef.current,
      );
      if (accepted?.verificationToken) leadVerification.set(accepted.verificationToken);
      if (otpCode) track("otp_verified", { purpose: "lead_contact" });
      setSent({ deduplicated: accepted?.deduplicated === true });
      setCodeStep(null);
      track("generate_lead", {
        ...(listing ?? { listing_id: propertyId }),
        lead_source: "listing_page",
        cta_location: ctaLocation,
        phone_verified:
          Boolean(otpCode || verificationToken) ||
          (user?.phoneVerified === true && user.phone === e164),
      });
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === "otp_required") {
        // First enquiry from this number (or the kept token has lapsed): verify it.
        if (verificationToken) leadVerification.clear();
        await sendCode(e164);
      } else if (caught instanceof ApiError && caught.code === "invalid_code") {
        setError(leadCodeMessage(caught));
        track("otp_failed", { purpose: "lead_contact", reason: "invalid_code" });
      } else {
        // The backend allows five enquiries an hour per caller, and reports how
        // long to wait in the Retry-After header.
        setError(caught instanceof ApiError ? caught.userMessage : "Could not send that enquiry.");
      }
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
          <SafetyLink from="enquiry_sent" />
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
            placeholder={MOBILE_PLACEHOLDER}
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

      {codeStep && (
        <div className="space-y-2 rounded-md border bg-muted/40 p-3" data-lead-code-step>
          <p className="text-sm">
            To keep enquiries genuine, we sent a code to{" "}
            <span className="font-medium">{displayNumber(codeStep.phone)}</span>. Enter it to send
            your enquiry. You won&apos;t be asked again on this device for 30 days.
          </p>
          <Label htmlFor={`${idPrefix}-code`}>Code</Label>
          <Input
            id={`${idPrefix}-code`}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={8}
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
          />
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <button
              type="button"
              className="underline underline-offset-4 disabled:no-underline disabled:opacity-60"
              disabled={resendIn > 0 || sending}
              onClick={() => void sendCode(codeStep.phone)}
            >
              {resendIn > 0 ? `Resend code in ${resendIn}s` : "Resend code"}
            </button>
            <button
              type="button"
              className="underline underline-offset-4"
              onClick={() => {
                setCodeStep(null);
                setError(null);
              }}
            >
              Change number
            </button>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <Button type="submit" className="h-11 w-full" disabled={sending}>
        {sending ? "Sending…" : codeStep ? "Verify and send" : `Contact the ${sellerNoun}`}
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

/** "+91 98765 43210" for the code step; the number the person just typed. */
function displayNumber(e164: string): string {
  const match = /^\+91(\d{5})(\d{5})$/.exec(e164);
  return match ? `+91 ${match[1]} ${match[2]}` : e164;
}
