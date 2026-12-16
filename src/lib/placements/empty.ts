import type { ListingType } from "@/lib/api/types";
import type { PromotedServeResponse } from "@/lib/api/types-seo";

/** What the serve API answers when nothing matches, and what a failure renders as. */
export function emptyPromoted(listingType: ListingType | null = null): PromotedServeResponse {
  return {
    context: { citySlug: null, localitySlug: null, listingType },
    top: [],
    sidebar: [],
    rail: [],
  };
}
