"use client";

import type { SeoListingDetail, SeoSeller } from "@/lib/api/types-seo";

/**
 * LOCAL STUB, written by fe1 in FE1-00 so the listing page's island mount
 * point (`src/components/listing/listing-contact-islands.tsx`) compiles in
 * wave 0. fe2 owns this file (FE2-00 moves `contact-card.tsx` here; FE2-03
 * builds the reveal flow). At integration, take fe2's version.
 *
 * Contract (backlog §1.4): `<ContactCard listing seller />`, props are fields of
 * the SEO detail (§3.2), no personal data. Renders nothing.
 */
export function ContactCard(props: { listing: SeoListingDetail; seller: SeoSeller }) {
  void props;
  return null;
}
