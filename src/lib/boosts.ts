/**
 * Boosts (F-09): which of the seller's listings can take one, and the words
 * for moving or ending one. The server decides eligibility and scope; this
 * only explains it before the seller asks.
 */
import type {
  OwnerListingResponse,
  PackageIneligibleReason,
  PlacementDelivery,
  PropertyStatus,
} from "@/lib/api/types";
import { formatDate } from "@/lib/format";

const STATUS_REASONS: Partial<Record<PropertyStatus, string>> = {
  DRAFT: "Draft: publish it first",
  PENDING_REVIEW: "Not live yet: publish it first",
  EXPIRED: "Expired: repost it first",
  SOLD: "Closed as sold",
  RENTED: "Closed as rented",
  ARCHIVED: "Archived",
};

/** Why a listing cannot be boosted, from its status; null when it can. */
export function boostBlockedReason(listing: Pick<OwnerListingResponse, "status">): string | null {
  return listing.status === "ACTIVE" ? null : (STATUS_REASONS[listing.status] ?? "Not live");
}

export const INELIGIBLE_COPY: Record<PackageIneligibleReason, string> = {
  listing_not_active:
    "This listing is not live, so it cannot be promoted. Publish or repost it first.",
  not_your_listing: "You can only promote your own listings.",
  sold_out:
    "Every slot for this boost is taken where this listing is. Try another listing or check back later.",
};

/** The seller's listings for the picker: live ones first, each with any reason it is disabled. */
export function boostChoices(listings: readonly OwnerListingResponse[]) {
  return [...listings]
    .map((listing) => ({ listing, blocked: boostBlockedReason(listing) }))
    .sort((a, b) => Number(a.blocked !== null) - Number(b.blocked !== null));
}

/** "Top of search in Bengaluru until 14 Jan 2027". */
export function boostSummary(
  placement: Pick<PlacementDelivery, "surfaceName" | "scopeName" | "endsOn">,
): string {
  return `${placement.surfaceName} in ${placement.scopeName} until ${formatDate(placement.endsOn)}`;
}

/** Where a boost may move: the seller's other live listings, same city first. */
export function moveTargets(
  listings: readonly OwnerListingResponse[],
  fromListingId: string | null | undefined,
  citySlug?: string | null,
): OwnerListingResponse[] {
  return listings
    .filter((listing) => listing.status === "ACTIVE" && listing.id !== fromListingId)
    .sort((a, b) => Number(b.citySlug === citySlug) - Number(a.citySlug === citySlug));
}

/** `409 placement_not_active` on move or end: it was moved or ended meanwhile. */
const PLACEMENT_NOT_ACTIVE =
  "This boost has already been moved or ended. Refresh to see where it is now.";

const MOVE_ERRORS: Record<string, string> = {
  scope_mismatch:
    "That listing is in another city or locality, and a boost stays where it was bought.",
  already_promoted: "That listing already has this boost for the same dates.",
  listing_not_eligible: "That listing is not live, so it cannot take the boost.",
  placement_not_active: PLACEMENT_NOT_ACTIVE,
};

export function moveErrorMessage(code: string, fallback: string): string {
  return MOVE_ERRORS[code] ?? fallback;
}

/** Why ending a boost was refused, in words; otherwise the API's own message. */
export function endErrorMessage(code: string, fallback: string): string {
  return code === "placement_not_active" ? PLACEMENT_NOT_ACTIVE : fallback;
}
