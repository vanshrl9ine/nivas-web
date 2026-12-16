/** What the "About promoted listings" tooltip says (PL-4). */
export const PROMOTED_EXPLANATION = "Sellers pay to show this home here. It matches your search.";

/**
 * The "Promoted" label every paid card shows next to its price (PL-4): text,
 * not colour alone, with contrast well above 4.5:1. Server-safe.
 *
 * Wave-0 version: the label and a native tooltip. FE2-05 adds the accessible
 * "About promoted listings" popover.
 */
export function PromotedChip() {
  return (
    <span
      className="inline-flex items-center rounded bg-amber-800 px-1.5 py-0.5 text-xs font-medium text-white"
      title={PROMOTED_EXPLANATION}
    >
      Promoted
    </span>
  );
}
