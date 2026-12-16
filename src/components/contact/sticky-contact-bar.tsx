"use client";

import type { ContactListing } from "./contact-listing";

export interface StickyContactBarProps {
  listing: ContactListing;
}

/**
 * The mobile contact bar (< 768 px, F-15, FE2-04): price, "Show phone" and
 * "Enquire", in the server HTML with its height reserved so it causes no
 * layout shift.
 *
 * Wave-0 stub with the final props; renders nothing until FE2-04.
 */
export function StickyContactBar({ listing }: StickyContactBarProps) {
  void listing;
  return null;
}
