import { ContactCard } from "@/components/contact/contact-card";
import { StickyContactBar } from "@/components/contact/sticky-contact-bar";
import { ReportListingButton } from "@/components/report/report-listing-button";
import type { SeoListingDetail } from "@/lib/api/types-seo";

/**
 * Where the listing page mounts fe2's contact islands (backlog §1.4). They are
 * server-rendered shells that hydrate; the props are SEO-detail fields only, so
 * no personal data reaches the HTML or the RSC payload (DEC-01).
 *
 * FE1-00 fixes the mount point and the props; FE1-04 places it on
 * `/properties/[slug]` (the contact card beside the specs, the report button
 * under them, the sticky bar at the end of the page for phones, T-14).
 */
export function ListingContactCard({ listing }: { listing: SeoListingDetail }) {
  return <ContactCard listing={listing} seller={listing.seller} />;
}

export function ListingReportButton({ listing }: { listing: SeoListingDetail }) {
  return <ReportListingButton listingId={listing.id} />;
}

export function ListingStickyContactBar({ listing }: { listing: SeoListingDetail }) {
  return <StickyContactBar listing={listing} />;
}
