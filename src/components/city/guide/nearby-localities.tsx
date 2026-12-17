import { TrackedLink } from "@/components/listing/tracked-link";
import type { NearbyLocality } from "@/lib/api/types-seo";
import { formatNumber } from "@/lib/format";
import { localityPath } from "@/lib/seo/urls";

/**
 * Localities nearest to this one with homes listed (FE1-14), nearest first,
 * linking to their hubs. Each link reports `select_item` with
 * `item_list_name=nearby_localities`; the locality slug stands in for the
 * item id (DEC-53).
 */
export function NearbyLocalities({
  citySlug,
  name,
  nearby,
}: {
  citySlug: string;
  name: string;
  nearby: readonly NearbyLocality[];
}) {
  const live = nearby.filter((locality) => locality.liveListings > 0);
  if (live.length === 0) return null;
  return (
    <nav aria-labelledby="nearby-localities" className="space-y-3">
      <h2 id="nearby-localities" className="text-xl font-semibold">
        Localities near {name}
      </h2>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {live.map((locality, index) => (
          <li key={locality.slug}>
            <TrackedLink
              href={localityPath(citySlug, locality.urlSlug)}
              params={{ listing_id: locality.slug, city: citySlug, locality: locality.slug }}
              listName="nearby_localities"
              position={index}
              className="flex items-baseline justify-between gap-3 rounded-md border px-3 py-2 text-sm hover:bg-accent"
            >
              <span className="font-medium">{locality.name}</span>
              <span className="text-muted-foreground">
                {formatNumber(Number(locality.distanceKm.toFixed(1)))} km ·{" "}
                {formatNumber(locality.liveListings)} {locality.liveListings === 1 ? "home" : "homes"}
              </span>
            </TrackedLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
