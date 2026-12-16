"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MapPin, Search } from "lucide-react";

import { ListingCardTile } from "@/components/listing-card-tile";
import { PropertyCard, PropertyCardSkeleton } from "@/components/property-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { localityApi, searchApi, shortlistApi } from "@/lib/api/endpoints";
import { useAuth } from "@/lib/auth-context";
import { useAsync } from "@/lib/use-async";

const QUICK_SEARCHES = [
  { label: "2 BHK in Koramangala", href: "/search?q=koramangala&bedrooms=2&listingType=RENT" },
  { label: "Villas for sale", href: "/search?listingType=SALE&propertyTypes=VILLA" },
  { label: "Verified rentals in Pune", href: "/search?city=Pune&listingType=RENT&verifiedOnly=true" },
  { label: "Near me", href: "/search?lat=12.9352&lon=77.6245&radiusKm=5&sort=DISTANCE" },
];

export default function HomePage() {
  const router = useRouter();
  const [query, setQuery] = useState("");

  // Doubles as a liveness check: if the API is down, the empty state below says so.
  const { data, loading, error } = useAsync(
    () => searchApi.search({ sort: "NEWEST", size: 6 }),
    [],
  );

  return (
    <div>
      <section className="border-b bg-gradient-to-b from-muted/50 to-background">
        <div className="mx-auto max-w-4xl px-4 py-20 text-center">
          <h1 className="text-balance text-4xl font-bold tracking-tight sm:text-5xl">
            Find your next home
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-balance text-lg text-muted-foreground">
            Flats, houses and villas to rent or buy, from owners and agents. Save a search and
            we will tell you when something new matches.
          </p>

          <form
            className="mx-auto mt-8 flex max-w-xl gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              router.push(query.trim() ? `/search?q=${encodeURIComponent(query.trim())}` : "/search");
            }}
          >
            <Input
              className="h-11"
              aria-label="Search listings"
              placeholder="Try: 2 bhk koramangala with parking"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <Button type="submit" size="lg">
              <Search className="size-4" />
              Search
            </Button>
          </form>

          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {QUICK_SEARCHES.map((item) => (
              <Button key={item.label} asChild variant="outline" size="sm">
                <Link href={item.href}>{item.label}</Link>
              </Button>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 py-12">
        <div className="mb-6 flex items-baseline justify-between">
          <h2 className="text-xl font-semibold">Recently listed</h2>
          <Button asChild variant="ghost" size="sm">
            <Link href="/search">View all</Link>
          </Button>
        </div>

        {loading && !data ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }, (_, index) => (
              <PropertyCardSkeleton key={index} />
            ))}
          </div>
        ) : error ? (
          <div className="rounded-lg border border-dashed py-12 text-center">
            <p className="font-medium">Listings could not be loaded</p>
            <p className="mt-1 text-sm text-muted-foreground">{error.userMessage}</p>
          </div>
        ) : data && data.results.content.length > 0 ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.results.content.map((property) => (
              <PropertyCard key={property.id} property={property} />
            ))}
          </div>
        ) : (
          <div className="rounded-lg border border-dashed py-12 text-center">
            <p className="font-medium">No listings yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Be the first: listing a property is free.
            </p>
            <Button asChild size="sm" className="mt-4">
              <Link href="/register?role=OWNER">Post property — free</Link>
            </Button>
          </div>
        )}
      </section>

      <Trending />

      <Cities />

      <RecentlyViewed />

    </div>
  );
}

/**
 * The visitor's own trail, signed in or not — the backend keys an anonymous
 * visitor by a hashed client fingerprint, since this is most useful to someone
 * who has not signed up yet. Waits for the session to be restored so a
 * signed-in user's trail is asked for with their token. Hidden when empty or
 * failing: it is a convenience, not the point of the page.
 */
function RecentlyViewed() {
  const { user, loading: sessionLoading } = useAuth();
  const { data } = useAsync(
    () => (sessionLoading ? Promise.resolve(null) : shortlistApi.recentlyViewed()),
    [sessionLoading, user?.id ?? null],
  );

  if (!data || data.length === 0) return null;

  return (
    <section className="mx-auto max-w-7xl px-4 pb-12">
      <h2 className="mb-6 text-xl font-semibold">Recently viewed</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {data.slice(0, 8).map((listing) => (
          <ListingCardTile key={listing.id} listing={listing} />
        ))}
      </div>
    </section>
  );
}

/**
 * What other visitors are looking at today. Hidden when empty or failing,
 * like the trail below: the page is still useful without it.
 */
function Trending() {
  const { data } = useAsync(() => searchApi.trending(4), []);
  if (!data || data.length === 0) return null;

  return (
    <section className="mx-auto max-w-7xl px-4 pb-12">
      <h2 className="mb-6 text-xl font-semibold">Trending today</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {data.map((property) => (
          <PropertyCard key={property.id} property={property} />
        ))}
      </div>
    </section>
  );
}

/** One tile per city, each opening that city's home page (where city placements show). */
function Cities() {
  const { data } = useAsync(() => localityApi.cities(), []);
  if (!data || data.length === 0) return null;

  return (
    <section className="mx-auto max-w-7xl px-4 pb-12">
      <h2 className="mb-6 text-xl font-semibold">Browse by city</h2>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {data.map((city) => (
          <li key={city}>
            <Link
              href={`/city/${city.toLowerCase()}`}
              className="flex items-center gap-2 rounded-lg border p-4 font-medium hover:bg-accent"
            >
              <MapPin className="size-4 text-muted-foreground" aria-hidden />
              {city}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
