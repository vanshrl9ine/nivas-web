import type { ListingType } from "@/lib/api/types";
import type { PromotedServeItem, PromotedServeResponse } from "@/lib/api/types-seo";

import { emptyPromoted } from "./empty";
import { promotedServeItem } from "./public-listing";

/** PL-6 caps: 3 above the results (2 on a hub, applied by the page), 1 spotlight, 2 in the rail. */
export const MAX_TOP = 3;
export const MAX_SIDEBAR = 1;
export const MAX_RAIL = 2;

function isItem(value: unknown): value is PromotedServeItem {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Partial<PromotedServeItem>;
  return (
    typeof item.surface === "string" &&
    typeof item.creativeSlot === "string" &&
    typeof item.placementId === "string" &&
    typeof item.impressionToken === "string" &&
    item.impressionToken.length > 0 &&
    typeof item.listing === "object" &&
    item.listing !== null &&
    typeof item.listing.id === "string"
  );
}

/**
 * The serve answer as the page may render it, whatever arrived: only complete
 * items (a promoted card must be labelled and countable, so no token, no
 * card), each listing at most once across top, sidebar and rail (PL-6), and
 * the PL-6 caps. Anything malformed is simply empty: promotion fails open.
 */
export function normalisePromoted(
  raw: unknown,
  listingType: ListingType | null = null,
): PromotedServeResponse {
  const empty = emptyPromoted(listingType);
  if (typeof raw !== "object" || raw === null) return empty;
  const body = raw as Partial<Record<keyof PromotedServeResponse, unknown>>;
  const seen = new Set<string>();

  const pick = (list: unknown, max: number): PromotedServeItem[] => {
    if (!Array.isArray(list)) return [];
    const out: PromotedServeItem[] = [];
    for (const candidate of list) {
      if (out.length >= max) break;
      if (!isItem(candidate) || seen.has(candidate.listing.id)) continue;
      seen.add(candidate.listing.id);
      // Only the fields a promoted card renders (review W1-FE2-1).
      out.push(promotedServeItem(candidate));
    }
    return out;
  };

  const context =
    typeof body.context === "object" && body.context !== null
      ? { ...empty.context, ...(body.context as PromotedServeResponse["context"]) }
      : empty.context;
  return {
    context,
    top: pick(body.top, MAX_TOP),
    sidebar: pick(body.sidebar, MAX_SIDEBAR),
    rail: pick(body.rail, MAX_RAIL),
  };
}
