import type { ListingType, PromotedResponse } from "@/lib/api/types";

/** What the serve API answers when nothing matches, and what a failure renders as. */
export function emptyPromoted(listingType: ListingType | null = null): PromotedResponse {
  return {
    context: { citySlug: null, localitySlug: null, listingType },
    top: [],
    sidebar: [],
    rail: [],
  };
}
