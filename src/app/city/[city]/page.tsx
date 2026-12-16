"use client";

import Link from "next/link";
import { use, useEffect, useRef } from "react";
import { ArrowRight, Bed, ImageOff, MapPin, Maximize } from "lucide-react";

import { PropertyCard, PropertyCardSkeleton } from "@/components/property-card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { homeApi, localityApi } from "@/lib/api/endpoints";
import type { HomePageResponse, HomeSection, PropertySummary } from "@/lib/api/types";
import { promotionParams, track } from "@/lib/analytics";
import { formatArea, formatBedrooms, formatPriceFor, humanise } from "@/lib/format";
import { useAsync } from "@/lib/use-async";

export default function CityHomePage({ params }: { params: Promise<{ city: string }> }) {
  const { city: slug } = use(params);
  const home = useAsync(() => homeApi.city(slug), [slug]);
  const cities = useAsync(() => localityApi.cities(), []);

  // The search page filters on the city's display name ("Bengaluru"), not the slug.
  const cityName =
    cities.data?.find((name) => name.toLowerCase() === slug.toLowerCase()) ?? humanise(slug);

  return (
    <div className="mx-auto max-w-7xl space-y-10 px-4 py-8">
      <header className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm text-muted-foreground">Homes in</p>
            <h1 className="text-3xl font-bold tracking-tight">{cityName}</h1>
          </div>
          <Button asChild variant="outline">
            <Link href={`/search?city=${encodeURIComponent(cityName)}`}>
              See all homes in {cityName}
              <ArrowRight className="size-4" />
            </Link>
          </Button>
        </div>
        {cities.data && <CitySwitcher cities={cities.data} current={slug} />}
      </header>

      {home.error ? (
        <Alert variant="destructive">
          <AlertTitle>Couldn&apos;t load {cityName}</AlertTitle>
          <AlertDescription>{home.error.message}</AlertDescription>
        </Alert>
      ) : !home.data ? (
        <RailSkeleton />
      ) : (
        <CityHome page={home.data} city={slug} cityName={cityName} />
      )}
    </div>
  );
}

function CityHome({ page, city, cityName }: { page: HomePageResponse; city: string; cityName: string }) {
  usePromotionImpressions(page, city);

  if (page.sections.every((section) => section.listings.length === 0)) {
    return (
      <p className="rounded-lg border border-dashed p-10 text-center text-muted-foreground">
        No homes are listed in {cityName} yet.
      </p>
    );
  }

  return (
    <>
      {page.sections.map((section) =>
        section.listings.length === 0 ? null : section.id === "takeover" ? (
          <TakeoverHero key={section.id} section={section} city={city} />
        ) : (
          <Rail key={section.id} section={section} city={city} />
        ),
      )}
    </>
  );
}

/**
 * Reports each paid section once per page load. A seeker who switches city
 * and comes back sees the placement again, so that is a second impression.
 */
function usePromotionImpressions(page: HomePageResponse, city: string) {
  const reported = useRef<HomePageResponse | null>(null);
  useEffect(() => {
    if (reported.current === page) return;
    reported.current = page;
    for (const section of page.sections) {
      if (section.kind === "PROMOTED" && section.listings.length > 0) {
        track("view_promotion", promotionParams(section, city));
      }
    }
  }, [page, city]);
}

function selectPromotion(section: HomeSection, city: string, listing: PropertySummary) {
  const params = promotionParams(section, city);
  track("select_promotion", {
    ...params,
    items: params.items.filter((item) => item.item_id === listing.id),
  });
}

/** The Audience Maximizer: one advertiser owns the top of the city page. */
function TakeoverHero({ section, city }: { section: HomeSection; city: string }) {
  const listing = section.listings[0];
  const href = `/properties/${listing.id}`;
  const onSelect = () => selectPromotion(section, city, listing);

  return (
    <section aria-label={section.title} className="overflow-hidden rounded-2xl border bg-card shadow-sm">
      <div className="grid md:grid-cols-[3fr_2fr]">
        <Link href={href} onClick={onSelect} className="relative block aspect-[16/10] bg-muted md:aspect-auto md:min-h-[24rem]">
          {listing.coverImageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={listing.coverImageUrl} alt={listing.title} className="size-full object-cover" />
          ) : (
            <div className="flex size-full items-center justify-center text-muted-foreground">
              <ImageOff className="size-10" />
            </div>
          )}
        </Link>

        <div className="flex flex-col justify-between gap-6 p-6 md:p-8">
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Badge className="bg-amber-500 text-white hover:bg-amber-500">Promoted</Badge>
              <span className="text-xs uppercase tracking-wide text-muted-foreground">{section.title}</span>
            </div>
            <h2 className="text-2xl font-semibold leading-tight">{listing.title}</h2>
            <p className="text-3xl font-bold">{formatPriceFor(listing.price, listing.listingType)}</p>
            <div className="space-y-2 text-sm text-muted-foreground">
              <p className="flex items-center gap-2">
                <MapPin className="size-4 shrink-0" />
                {[listing.localityName, humanise(listing.city)].filter(Boolean).join(", ")}
              </p>
              <p className="flex flex-wrap gap-x-4 gap-y-1">
                {listing.bedrooms != null && (
                  <span className="flex items-center gap-1">
                    <Bed className="size-4" />
                    {formatBedrooms(listing.bedrooms)}
                  </span>
                )}
                {listing.areaSqft && (
                  <span className="flex items-center gap-1">
                    <Maximize className="size-4" />
                    {formatArea(listing.areaSqft)}
                  </span>
                )}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link href={href} onClick={onSelect}>
                View home
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href={`${href}#contact`} onClick={onSelect}>
                Enquire
              </Link>
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}

function Rail({ section, city }: { section: HomeSection; city: string }) {
  const promoted = section.kind === "PROMOTED";
  return (
    <section aria-label={section.title} className="space-y-4">
      <h2 className="text-xl font-semibold">{section.title}</h2>
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {section.listings.map((listing) => (
          <PropertyCard
            key={listing.id}
            property={listing}
            promoted={promoted}
            onSelect={promoted ? () => selectPromotion(section, city, listing) : undefined}
          />
        ))}
      </div>
    </section>
  );
}

function CitySwitcher({ cities, current }: { cities: string[]; current: string }) {
  return (
    <nav aria-label="Cities" className="flex flex-wrap gap-2">
      {cities.map((name) => {
        const slug = name.toLowerCase();
        const active = slug === current.toLowerCase();
        return (
          <Button key={name} asChild size="sm" variant={active ? "default" : "outline"}>
            <Link href={`/city/${slug}`} aria-current={active ? "page" : undefined}>
              {name}
            </Link>
          </Button>
        );
      })}
    </nav>
  );
}

function RailSkeleton() {
  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {Array.from({ length: 4 }, (_, i) => (
        <PropertyCardSkeleton key={i} />
      ))}
    </div>
  );
}
