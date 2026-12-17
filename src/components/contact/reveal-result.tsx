"use client";

import { MessageCircle, Phone } from "lucide-react";

import { OpenLinkButton } from "@/components/contact/open-link-button";
import { SafetyLink } from "@/components/safety-link";
import type { ContactRevealResponse } from "@/lib/api/types";

/**
 * The seller's number after a reveal: call and WhatsApp buttons, plus the
 * address when the listing keeps it private publicly (F-27). Rendered only
 * from a reveal response, so it never reaches server HTML. The buttons open
 * their links on click and carry no `href`, so GA's outbound-click tracking
 * never records the number (W2-GATE-6).
 */
export function RevealResult({ result }: { result: ContactRevealResponse }) {
  return (
    <div className="space-y-3 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm dark:border-emerald-900 dark:bg-emerald-950">
      <p className="text-muted-foreground">{result.seller.displayName}&apos;s number</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <OpenLinkButton action="call" url={`tel:${result.phone}`} className="h-11 flex-1">
          <Phone aria-hidden />
          {result.displayPhone}
        </OpenLinkButton>
        <OpenLinkButton
          action="whatsapp"
          url={result.whatsappUrl}
          variant="outline"
          className="h-11 flex-1"
        >
          <MessageCircle aria-hidden />
          WhatsApp
        </OpenLinkButton>
      </div>
      <p className="text-xs text-muted-foreground">
        Visit the home before you pay anything. <SafetyLink from="reveal" />
      </p>
      {result.address && (
        <p>
          <span className="font-medium">Address: </span>
          {result.address.line}
          {result.address.pincode ? `, ${result.address.pincode}` : ""}
        </p>
      )}
    </div>
  );
}
