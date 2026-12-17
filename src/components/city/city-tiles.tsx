import Link from "next/link";
import { MapPin } from "lucide-react";

import type { PlaceCity } from "@/lib/api/types-seo";
import { formatNumber } from "@/lib/format";
import { cityPath, isSlug } from "@/lib/seo/urls";

/** One tile per launch city, with its active-listing count when the roll-up has it. */
export function CityTiles({ cities, counts }: { cities: PlaceCity[]; counts: Map<string, number> }) {
  const linkable = cities.filter((city) => isSlug(city.slug));
  if (linkable.length === 0) return null;
  return (
    <section aria-labelledby="browse-by-city" className="space-y-4">
      <h2 id="browse-by-city" className="text-xl font-semibold">
        Browse by city
      </h2>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {linkable.map((city) => {
          const count = counts.get(city.slug) ?? 0;
          return (
            <li key={city.slug}>
              <Link
                href={cityPath(city.slug)}
                className="flex items-start gap-2 rounded-lg border p-4 hover:bg-accent"
              >
                <MapPin className="mt-0.5 size-4 text-muted-foreground" aria-hidden />
                <span>
                  <span className="block font-medium">{city.name}</span>
                  <span className="block text-sm text-muted-foreground">
                    {count > 0 ? `${formatNumber(count)} ${count === 1 ? "home" : "homes"}` : city.state}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
