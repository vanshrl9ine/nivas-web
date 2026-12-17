import { promotedItemProps } from "@/components/listing/island-props";
import { AboutPromotedListings } from "@/components/promoted/about-promoted";
import { PromotedSlot } from "@/components/promoted/promoted-slot";
import { PropertyCard } from "@/components/property-card";
import type { PromotedServeItem, SeoHomeListing, SeoHomeSection } from "@/lib/api/types-seo";
import type { ItemListName } from "@/lib/analytics";

/**
 * The rails of `/` and `/city/{c}` as the home API returns them, server-rendered.
 * Renders whichever sections come back (F-23: "trending" only when the API
 * sends it, "recent" otherwise). Promoted items go through fe2's
 * `PromotedSlot`, which labels and counts them on the shared beacon (F-08 AC5);
 * an item in a promoted section without a promotion block is never shown, so no
 * unlabelled paid card can appear. "About promoted listings" sits once, next
 * to the heading of the first promoted section shown (PL-4).
 */
/**
 * One responsive grid for every promoted section, the takeover included
 * (PM-SEEKER-08): a single column stretched one card across the whole desktop
 * width and pushed the organic rails below the fold.
 */
export const PROMOTED_GRID = "grid gap-4 sm:grid-cols-2 lg:grid-cols-3";

export function HomeSections({ sections, listName }: { sections: SeoHomeSection[]; listName: ItemListName }) {
  const promoted = numberPromoted(sections);
  const firstPromoted = firstShownPromoted(sections, promoted);
  return (
    <>
      {sections.map((section, sectionIndex) => {
        if (section.listings.length === 0) return null;
        const headingId = `rail-${section.id}`;

        if (section.kind === "PROMOTED") {
          const items = promoted[sectionIndex];
          if (items.length === 0) return null;
          const takeover = section.id === "takeover";
          return (
            <section key={section.id} aria-labelledby={headingId} className="space-y-4" data-section={section.id}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id={headingId} className={takeover ? "text-2xl font-bold tracking-tight" : "text-xl font-semibold"}>
                  {section.title}
                </h2>
                {sectionIndex === firstPromoted && <AboutPromotedListings />}
              </div>
              <div className={PROMOTED_GRID}>
                {items.map(({ item, position }) => (
                  <PromotedSlot
                    key={item.placementId}
                    item={item}
                    position={position}
                    listName={listName}
                    variant="card"
                  />
                ))}
              </div>
            </section>
          );
        }

        return (
          <section key={section.id} aria-labelledby={headingId} className="space-y-4" data-section={section.id}>
            <h2 id={headingId} className="text-xl font-semibold">
              {section.title}
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {section.listings.map((listing, index) => (
                <PropertyCard key={listing.id} summary={listing} position={index} listName={listName} />
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}

/** Per section, its labelled promoted items with their 1-based place among all promoted cards on the page. */
export function numberPromoted(
  sections: SeoHomeSection[],
): { item: PromotedServeItem; position: number }[][] {
  let position = 0;
  return sections.map((section) =>
    section.kind !== "PROMOTED"
      ? []
      : section.listings.flatMap((listing) => {
          const item = promotedItemOf(listing);
          if (!item) return [];
          position += 1;
          return [{ item, position }];
        }),
  );
}

/** The index of the first promoted section that renders a card, or -1. */
export function firstShownPromoted(
  sections: SeoHomeSection[],
  promoted: ReturnType<typeof numberPromoted> = numberPromoted(sections),
): number {
  return sections.findIndex((section, index) => section.kind === "PROMOTED" && promoted[index].length > 0);
}

/** A home-rail item in the serve API's shape, or null when it carries no promotion. */
export function promotedItemOf(listing: SeoHomeListing): PromotedServeItem | null {
  const { promotion, ...summary } = listing;
  if (!promotion || !promotion.impressionToken) return null;
  return promotedItemProps({ ...promotion, listing: summary });
}
