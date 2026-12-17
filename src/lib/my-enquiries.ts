/**
 * "My enquiries" (F-16): what the signed-in person asked about, and which
 * numbers they viewed. Rows are words and links only; the revealed number is
 * shown on screen and never leaves it (no analytics, no URL).
 */
import type { MyEnquiry } from "@/lib/api/types";
import { indianMobileE164 } from "@/lib/contact-reveal";
import { formatPrice } from "@/lib/format";
import { redactContactDetails } from "@/lib/seo/redact";
import { listingPath } from "@/lib/seo/urls";

export const NO_LONGER_LISTED = "No longer listed";

export interface EnquiryRow {
  id: string;
  title: string;
  /** Null for a closed or removed listing: it is named, not linked. */
  href: string | null;
  place: string | null;
  price: string | null;
  image: string | null;
  kind: "Enquiry sent" | "Phone viewed";
  message: string | null;
  /** E.164 for `tel:`; only on the person's own reveals. */
  phone: string | null;
  createdAt: string;
}

export function enquiryRow(enquiry: MyEnquiry): EnquiryRow {
  const listing = enquiry.listing;
  const live = Boolean(listing?.live);
  return {
    id: enquiry.id,
    // The seller's title, scrubbed: an enquiry is not a reveal (DEC-01).
    title: listing ? redactContactDetails(listing.title) : "A listing that has been removed",
    href: listing && live ? listingPath(listing) : null,
    place: listing ? [listing.localityName, listing.city].filter(Boolean).join(", ") || null : null,
    price: listing ? formatPrice(listing.price) : null,
    image: listing && live ? listing.coverImageUrl : null,
    kind: enquiry.type === "CONTACT_REVEAL" ? "Phone viewed" : "Enquiry sent",
    message: enquiry.message?.trim() || null,
    phone: enquiry.type === "CONTACT_REVEAL" ? enquiry.revealedPhone : null,
    createdAt: enquiry.createdAt,
  };
}

/** Newest first, whatever order they arrive in. */
export function enquiryRows(enquiries: readonly MyEnquiry[]): EnquiryRow[] {
  return [...enquiries].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(enquiryRow);
}

/**
 * "+91 98450 12345" from "+919845012345", and from an Indian mobile stored
 * without its country code ("9845012345", "09845012345", "919845012345"), so
 * every number on a page reads the same way (PM-SELLER-07); anything else as
 * it came.
 */
export function displayPhone(phone: string): string {
  const match = /^\+91(\d{5})(\d{5})$/.exec(indianMobileE164(phone) ?? phone);
  return match ? `+91 ${match[1]} ${match[2]}` : phone;
}

/** The number to dial: an Indian mobile as E.164, anything else as it came. */
export function dialPhone(phone: string): string {
  return indianMobileE164(phone) ?? phone;
}
