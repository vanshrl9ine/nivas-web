import Link from "next/link";

import type { PlaceCity } from "@/lib/api/types-seo";
import { cityPath, isSlug } from "@/lib/seo/urls";

/** Links to every active city hub, server-rendered so crawlers follow them. */
export function CitySwitcher({ cities, current }: { cities: PlaceCity[]; current?: string }) {
  const linkable = cities.filter((city) => isSlug(city.slug));
  if (linkable.length === 0) return null;
  return (
    <nav aria-label="Other cities">
      <ul className="flex flex-wrap gap-2">
        {linkable.map((city) => (
          <li key={city.slug}>
            <Link
              href={cityPath(city.slug)}
              aria-current={city.slug === current ? "page" : undefined}
              className={
                city.slug === current
                  ? "inline-flex rounded-full bg-primary px-3 py-1 text-sm text-primary-foreground"
                  : "inline-flex rounded-full border px-3 py-1 text-sm hover:bg-accent"
              }
            >
              {city.name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
