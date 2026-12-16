"use client";

import type { PublicSeller } from "@/lib/api/types";

import type { ContactListing } from "./contact-listing";

export interface ContactCardProps {
  listing: ContactListing;
  seller: PublicSeller;
}

/**
 * The contact panel on a listing page (FE2-03): who is selling, "Phone
 * verified", "Show phone number" through the verified reveal (DEC-01), and
 * the enquiry form. Never renders a phone number it did not get from a reveal.
 *
 * Wave-0 stub with the final props; renders nothing until FE2-03.
 */
export function ContactCard({ listing, seller }: ContactCardProps) {
  void listing;
  void seller;
  return null;
}
