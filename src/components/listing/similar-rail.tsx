import Link from "next/link";

import { AboutPromotedListings } from "@/components/promoted/about-promoted";
import { PromotedSlot } from "@/components/promoted/promoted-slot";
import { PropertyCard } from "@/components/property-card";
import type { ItemListName, ListingItem } from "@/lib/analytics";
import type { PromotedServeItem, SeoListingDetail, SeoPropertySummary } from "@/lib/api/types-seo";
import { getPromoted } from "@/lib/placements/serve";
import { landingPath, cityPath, localityPath } from "@/lib/seo/urls";
import { COMMERCIAL_TYPES } from "@/lib/seo/listing-text";
import { getSimilar } from "@/lib/server/api";

import { promotedItemProps } from "./island-props";
import { ListViewTracker } from "./list-view-tracker";
import { railItems } from "./similar-items";

const LIST_NAME: ItemListName = "similar_homes";

type RailListing = Pick<SeoListingDetail, "id" | "propertyType" | "listingType" | "city" | "locality">;

/**
 * Similar homes under a listing (F-05, F-06), rendered inside `<Suspense>`
 * so the listing itself never waits for it. Organic homes from `/similar`
 * and, in parallel, up to two conquest cards (SIMILAR_RAIL) at rail positions
 * 1 and 4. Either call failing or taking too long just leaves the rail (or
 * the promotion) out. Not on office or shop listings' conquest.
 */
export async function SimilarRail({ listing }: { listing: RailListing }) {
  const conquest = !COMMERCIAL_TYPES.has(listing.propertyType);
  const [similar, promoted] = await Promise.all([
    getSimilar(listing.id).catch((): SeoPropertySummary[] => []),
    conquest
      ? getPromoted({ surfaces: ["SIMILAR_RAIL"], forListing: listing.id })
          .then((response) => response.rail)
          .catch((): PromotedServeItem[] => [])
      : Promise.resolve<PromotedServeItem[]>([]),
  ]);

  const items = railItems(listing.id, similar, promoted);
  if (!items) return null;

  const gaItems: ListingItem[] = items.flatMap((entry, index) =>
    entry.kind === "organic"
      ? [
          {
            item_id: entry.summary.id,
            ...(entry.summary.propertyType ? { item_category: entry.summary.propertyType } : {}),
            ...(entry.summary.localitySlug ? { location_id: entry.summary.localitySlug } : {}),
            ...(entry.summary.price != null ? { price: entry.summary.price } : {}),
            index,
          },
        ]
      : [],
  );

  const more = seeMore(listing);
  return (
    <section aria-labelledby="similar-homes" className="mt-10 space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="similar-homes" className="text-xl font-semibold">
          Similar homes
        </h2>
        {items.some((entry) => entry.kind === "promoted") && <AboutPromotedListings className="mr-auto" />}
        <Link href={more.href} className="text-sm text-primary hover:underline">
          {more.text}
        </Link>
      </div>
      <ListViewTracker listName={LIST_NAME} items={gaItems}>
        <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((entry) =>
            entry.kind === "organic" ? (
              <li key={entry.summary.id}>
                <PropertyCard summary={entry.summary} position={entry.index} listName={LIST_NAME} />
              </li>
            ) : (
              <li key={entry.item.placementId}>
                <PromotedSlot item={promotedItemProps(entry.item)} position={entry.position} listName={LIST_NAME} variant="rail" />
              </li>
            ),
          )}
        </ol>
      </ListViewTracker>
    </section>
  );
}

/** "See more in Koramangala": the same purpose's landing for the locality, else the hub. */
function seeMore(listing: RailListing): { href: string; text: string } {
  const place = listing.locality?.name ?? listing.city.name;
  const href =
    landingPath({
      listingType: listing.listingType,
      group: "properties",
      citySlug: listing.city.slug,
      localityUrlSlug: listing.locality?.urlSlug ?? null,
    }) ?? (listing.locality ? localityPath(listing.city.slug, listing.locality.urlSlug) : cityPath(listing.city.slug));
  return { href, text: `See more in ${place}` };
}
