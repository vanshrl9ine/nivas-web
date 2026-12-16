import type { PromotedServeItem } from "@/lib/api/types-seo";

export interface PromotionTracking {
  /** Attach to the slot's outer element: impressions are measured on it. */
  ref: (element: Element | null) => void;
  /** Call from the card's click handler, before navigation. */
  onClick: () => void;
}

const NO_TRACKING: PromotionTracking = { ref: () => {}, onClick: () => {} };

/**
 * Counts one promoted slot (FE2-05): an impression once it has been at least
 * 50 % visible for 1 s, at most once per page view, and the click. Each sends
 * GA `view_promotion` / `select_promotion` (PL-8) and the server beacon
 * (§3.11, PL-9); a click also keeps the token for lead attribution.
 *
 * `position` is the slot's 1-based place among the promoted cards rendered.
 *
 * Wave-0 stub with the final signature: tracks nothing yet.
 */
export function usePromotionTracking(
  item: PromotedServeItem,
  position: number,
): PromotionTracking {
  void item;
  void position;
  return NO_TRACKING;
}
