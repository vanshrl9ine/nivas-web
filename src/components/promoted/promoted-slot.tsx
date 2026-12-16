"use client";

import type { PromotedServeItem } from "@/lib/api/types-seo";

export type PromotedSlotVariant = "card" | "spotlight" | "rail";

export interface PromotedSlotProps {
  /** One item from the serve API (§3.10), or a home-page item's promotion with its listing. */
  item: PromotedServeItem;
  /** 1-based place among the promoted cards on the page. */
  position: number;
  /** The list this slot sits in, for analytics ("search_results", "similar_homes", ...). */
  listName: string;
  /** card: a property card with the chip; spotlight: the sidebar card; rail: similar homes. */
  variant?: PromotedSlotVariant;
}

/**
 * One paid placement, always labelled "Promoted" (PL-4) and tracked (PL-8,
 * PL-9). Promoted cards never feed counts, headings, meta or ItemList.
 *
 * Wave-0 stub with the final props: renders nothing until FE2-05, so no
 * unlabelled or untracked promotion can appear in the meantime.
 */
export function PromotedSlot({ item, position, listName, variant = "card" }: PromotedSlotProps) {
  void item;
  void position;
  void listName;
  void variant;
  return null;
}
