/** What the "About promoted listings" explanation says (PL-4). */
export const PROMOTED_EXPLANATION = "Sellers pay to show this home here. It matches your search.";

/**
 * The chip's colours: white on amber-800, 7.1:1 (PL-4 asks ≥ 4.5:1; the old
 * white-on-amber-500 badge was 2.1:1). A test checks the ratio.
 */
export const PROMOTED_CHIP_COLORS = { background: "#92400e", text: "#ffffff" } as const;

/**
 * The "Promoted" label every paid card shows next to its price (PL-4): text,
 * not colour alone. Server-safe and not interactive, because it sits inside
 * the card's link: the explanation is a tooltip for pointers and part of the
 * accessible text for screen readers. Pages that show promoted cards also
 * render `<AboutPromotedListings />` once, a real button with the same text.
 */
export function PromotedChip() {
  return (
    <span
      className="inline-flex shrink-0 items-center rounded bg-[#92400e] px-1.5 py-0.5 text-xs font-medium text-white"
      title={PROMOTED_EXPLANATION}
      data-promoted-chip=""
    >
      Promoted
      <span className="sr-only">. {PROMOTED_EXPLANATION}</span>
    </span>
  );
}
