import Link from "next/link";
import type { ReactNode } from "react";
import { Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { CityLink } from "@/lib/launch-cities";
import { cityPath } from "@/lib/seo/urls";

export interface ErrorPageBodyProps {
  /** Small label above the heading, e.g. "Error 404". */
  eyebrow: string;
  heading: string;
  message: ReactNode;
  /** Cities to suggest; rendered as links to their hubs. */
  cities: readonly CityLink[];
  /** Extra actions under the message (e.g. "Try again"). */
  actions?: ReactNode;
}

/**
 * The shared body of the 404 and 500 pages (tech-design §7.3): it keeps the
 * site header around it, offers search, and links the top cities and home.
 * No personal data and no promotion (PL-11). Server-safe: no hooks.
 */
export function ErrorPageBody({ eyebrow, heading, message, cities, actions }: ErrorPageBodyProps) {
  return (
    <div className="mx-auto max-w-2xl px-4 py-16 sm:py-24">
      <p className="text-sm font-medium text-muted-foreground">{eyebrow}</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">{heading}</h1>
      <div className="mt-4 text-muted-foreground">{message}</div>
      {actions && <div className="mt-6 flex flex-wrap gap-3">{actions}</div>}

      <form action="/search" method="get" role="search" className="mt-10 flex gap-2">
        <label htmlFor="error-search" className="sr-only">
          Search homes
        </label>
        <input
          id="error-search"
          name="q"
          type="search"
          placeholder="Search by locality, project or landmark"
          className="h-11 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        <Button type="submit" className="h-11 px-4">
          <Search aria-hidden />
          Search
        </Button>
      </form>

      {cities.length > 0 && (
        <nav aria-label="Homes by city" className="mt-10">
          <h2 className="text-sm font-medium">Browse homes by city</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {cities.map((city) => (
              <li key={city.slug}>
                <Link
                  href={cityPath(city.slug)}
                  className="inline-flex h-11 items-center rounded-full border px-4 text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  {city.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}

      <p className="mt-10 text-sm">
        <Link href="/" className="font-medium underline underline-offset-4">
          Go to the Nivas home page
        </Link>
      </p>
    </div>
  );
}
