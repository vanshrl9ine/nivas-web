import { promotedServeItem } from "@/lib/placements/public-listing";

import { PromotedSlotView, type PromotedSlotProps } from "./promoted-slot-view";

export type { PromotedSlotProps, PromotedSlotVariant } from "./promoted-slot-view";
export { promotionAllowedOn } from "./promotion-allowed";

/**
 * One paid placement, always labelled "Promoted" (PL-4) and tracked (PL-8,
 * PL-9). Promoted cards never feed counts, headings, meta or ItemList: pages
 * keep them out of those themselves; this component only renders and counts.
 * An incomplete item (no token) renders nothing: a card that can't be counted
 * isn't shown.
 *
 * Deliberately not a client component: on a server page this runs on the
 * server and copies only the fields a promoted card renders
 * (`promotedServeItem`) before the item crosses into the client view, so the
 * seller's title, coordinates and any field the API adds later never reach
 * the page's RSC payload (review W1-FE2-1), whatever the caller passes.
 */
export function PromotedSlot(props: PromotedSlotProps) {
  if (!props.item?.listing?.id || !props.item.impressionToken) return null;
  return <PromotedSlotView {...props} item={promotedServeItem(props.item)} />;
}
