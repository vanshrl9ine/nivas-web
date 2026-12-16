"use client";

import { openCookieSettings } from "@/components/analytics";

/** "Cookie settings" in the footer: reopens the analytics consent banner. */
export function CookieSettingsButton({ className }: { className?: string }) {
  return (
    <button type="button" className={className} onClick={openCookieSettings}>
      Cookie settings
    </button>
  );
}
