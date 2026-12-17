"use client";

import * as React from "react";

import { Button } from "@/components/ui/button";

/**
 * Opens a phone, WhatsApp or mail link from a click, with no `href` in the
 * page (W2-GATE-6). GA4 enhanced measurement records the URL of every
 * outbound link a visitor clicks, and `https://wa.me/91…` is the person's
 * number; a button that opens the URL itself is never seen by that listener.
 * Web links open in a new tab without an opener; `tel:` and `mailto:` hand
 * over to the phone or mail app in place.
 */
export function openContactLink(url: string): void {
  if (/^https:\/\//i.test(url)) {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }
  if (/^(tel|mailto):/i.test(url)) window.location.assign(url);
}

/** What the button does, for tests and styling; never the number itself. */
export type ContactAction = "call" | "whatsapp" | "email";

export function OpenLinkButton({
  url,
  action,
  onClick,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "asChild" | "type"> & {
  url: string;
  action: ContactAction;
}) {
  return (
    <Button
      type="button"
      data-contact-action={action}
      {...props}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) openContactLink(url);
      }}
    />
  );
}
