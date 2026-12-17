import type { ApiError } from "@/lib/api/client";
import type { PropertyStatus } from "@/lib/api/types";
import { isClosed } from "@/lib/listing-lifecycle";

/**
 * The edit route's heading and line when the listing can't be loaded
 * (PM-SELLER-13): an h1 like every other page, and our own words, never the
 * API's detail, which names the listing id.
 */
export function editListingErrorCopy(error: Pick<ApiError, "status">): {
  title: string;
  body: string;
} {
  if (error.status === 404) {
    return {
      title: "Listing not found",
      body: "There is no listing at this address. It may have been deleted.",
    };
  }
  if (error.status === 403) {
    return {
      title: "That isn't your listing",
      body: "You can only edit listings you posted from this account.",
    };
  }
  return {
    title: "Could not load this listing",
    body: "Something went wrong on our side. Try again in a moment.",
  };
}

/** The edit page's h1: a closed listing is shown, not edited (PM-SELLER-11). */
export function editListingHeading(status: PropertyStatus): string {
  return isClosed(status) ? "Closed listing" : "Edit listing";
}
