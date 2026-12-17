"use client";

import { useEffect, useRef } from "react";

import { track, type ListingParams } from "@/lib/analytics";
import { recordListingView } from "@/lib/api/listing-views";

/**
 * Counts one view per page load in the browser (tech-design §1.3): the server
 * render is anonymous and cached, so it records nothing, and neither does a
 * crawler that doesn't run scripts. Also reports GA `view_item`.
 */
export function ListingViewBeacon({ listingId, params }: { listingId: string; params: ListingParams }) {
  const sent = useRef<string | null>(null);

  useEffect(() => {
    // Once per listing per mount, also under React's development double effects.
    if (sent.current === listingId) return;
    sent.current = listingId;
    void recordListingView(listingId);
    track("view_item", params);
  }, [listingId, params]);

  return null;
}
