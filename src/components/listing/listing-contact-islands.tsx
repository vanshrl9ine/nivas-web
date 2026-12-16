import { ContactCard } from "@/components/contact/contact-card";
import { StickyContactBar } from "@/components/contact/sticky-contact-bar";
import { ReportListingButton } from "@/components/report/report-listing-button";
import type { ContactListing } from "@/components/contact/contact-listing";
import type { SeoSeller } from "@/lib/api/types-seo";

/**
 * Where the listing page mounts fe2's contact islands (backlog §1.4). They are
 * server-rendered shells that hydrate. The page builds their props field by
 * field (`contactListingProps`, `sellerProps` in ./island-props), so only those
 * fields reach the RSC payload; none of them is personal data (DEC-01).
 */
export function ListingContactCard({
  listing,
  seller,
}: {
  listing: ContactListing;
  seller: SeoSeller;
}) {
  return <ContactCard listing={listing} seller={seller} />;
}

export function ListingReportButton({ listingId }: { listingId: string }) {
  return <ReportListingButton listingId={listingId} />;
}

export function ListingStickyContactBar({
  listing,
  seller,
  slug,
}: {
  listing: ContactListing;
  seller: SeoSeller;
  slug: string;
}) {
  return <StickyContactBar listing={{ ...listing, seller, slug }} />;
}
