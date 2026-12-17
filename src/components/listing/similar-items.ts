import type { PromotedServeItem, SeoPropertySummary } from "@/lib/api/types-seo";

/** At most eight homes in the rail, promoted included. */
export const RAIL_SIZE = 8;
/** Organic homes the rail needs before it is shown at all (F-05). */
export const RAIL_MIN_ORGANIC = 2;
/** 0-based rail positions of the promoted cards: rail positions 1 and 4 (§A4.2). */
export const RAIL_PROMOTED_SLOTS: readonly number[] = [0, 3];

export type RailItem =
  | { kind: "organic"; summary: SeoPropertySummary; index: number }
  | { kind: "promoted"; item: PromotedServeItem; position: number };

/**
 * The rail in display order, or null when there aren't enough organic homes.
 * Promoted cards only appear inside a rendered rail; the organic copy of a
 * promoted home is removed (PL-5); the viewed listing never appears.
 */
export function railItems(
  viewedId: string,
  similar: readonly SeoPropertySummary[],
  promoted: readonly PromotedServeItem[],
): RailItem[] | null {
  const organicAll = similar.filter((summary) => summary.id !== viewedId);
  if (organicAll.length < RAIL_MIN_ORGANIC) return null;

  const paid = promoted
    .filter((item) => item.listing && item.listing.id !== viewedId && item.impressionToken)
    .filter((item, i, all) => all.findIndex((other) => other.listing.id === item.listing.id) === i)
    .slice(0, RAIL_PROMOTED_SLOTS.length);
  const paidIds = new Set(paid.map((item) => item.listing.id));
  const organic = organicAll.filter((summary) => !paidIds.has(summary.id));

  const items: RailItem[] = [];
  let next = 0;
  let paidNext = 0;
  while (items.length < RAIL_SIZE && (next < organic.length || paidNext < paid.length)) {
    const slot = items.length;
    if (paidNext < paid.length && (RAIL_PROMOTED_SLOTS.includes(slot) || next >= organic.length)) {
      items.push({ kind: "promoted", item: paid[paidNext], position: paidNext + 1 });
      paidNext += 1;
    } else if (next < organic.length) {
      items.push({ kind: "organic", summary: organic[next], index: next });
      next += 1;
    } else {
      break;
    }
  }
  return items;
}
