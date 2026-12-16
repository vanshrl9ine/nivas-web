"use client";

import { MessageCircle, Phone } from "lucide-react";

import { SafetyLink } from "@/components/safety-link";
import { Button } from "@/components/ui/button";
import type { ContactRevealResponse } from "@/lib/api/types";

/**
 * The seller's number after a reveal: a `tel:` link and WhatsApp, plus the
 * address when the listing keeps it private publicly (F-27). Rendered only
 * from a reveal response, so it never reaches server HTML.
 */
export function RevealResult({ result }: { result: ContactRevealResponse }) {
  return (
    <div className="space-y-3 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm dark:border-emerald-900 dark:bg-emerald-950">
      <p className="text-muted-foreground">{result.seller.displayName}&apos;s number</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button asChild className="h-11 flex-1">
          <a href={`tel:${result.phone}`}>
            <Phone aria-hidden />
            {result.displayPhone}
          </a>
        </Button>
        <Button asChild variant="outline" className="h-11 flex-1">
          <a href={result.whatsappUrl} target="_blank" rel="noopener noreferrer nofollow">
            <MessageCircle aria-hidden />
            WhatsApp
          </a>
        </Button>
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
