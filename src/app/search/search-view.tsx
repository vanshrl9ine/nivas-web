"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Bookmark, MapPin, Navigation, SearchIcon, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";

import { GetAlertsButton } from "@/components/discovery/get-alerts-button";
import { NoResultsHelp } from "@/components/discovery/no-results-help";
import { Pager } from "@/components/pager";
import { FilterTabs } from "@/components/filter-tabs";
import { SearchMap } from "@/components/map/search-map";
import { AboutPromotedListings } from "@/components/promoted/about-promoted";
import { PromotedSlot } from "@/components/promoted/promoted-slot";
import { PropertyCard, PropertyCardSkeleton } from "@/components/property-card";
import { SearchCombobox } from "@/components/search/search-combobox";
import { SaveSearchDialog } from "@/components/search/save-search-dialog";
import { SearchFilters } from "@/components/search/search-filters";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { searchApi } from "@/lib/api/endpoints";
import type { SearchCriteria, SortOption } from "@/lib/api/types";
import { SORT_OPTIONS } from "@/lib/api/types";
import { useAuth } from "@/lib/auth-context";
import { formatNumber, formatPrice } from "@/lib/format";
import {
  countActiveFilters,
  criteriaFromSearchParams,
  criteriaToSearchParams,
  describeSearch,
  SORT_LABELS,
} from "@/lib/search-params";
import { searchParams as searchEventParams, track } from "@/lib/analytics";
import { normalisePromoted } from "@/lib/placements/normalise";
import { layoutSearchPromoted, searchPromotedParams } from "@/lib/placements/search-layout";
import { useAsync } from "@/lib/use-async";
import { mapTilesConfigured } from "@/lib/map-tiles";
import { rememberSearch } from "@/lib/recent-searches";
import { currentPoint, NO_LOCATION } from "@/lib/near-me";
import { searchViewMode, withSearchView, type SearchViewMode } from "@/lib/search-view-mode";

const VIEW_OPTIONS = [
  { value: "list", label: "List" },
  { value: "map", label: "Map" },
] as const;

export function SearchView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const [queryDraft, setQueryDraft] = useState<string | null>(null);

  // The URL is the single source of truth for the search — see lib/search-params.
  const criteria = useMemo(
    () => criteriaFromSearchParams(new URLSearchParams(searchParams.toString())),
    [searchParams],
  );

  // List or map (F-37): kept in the URL beside the criteria, never part of them.
  const mapsOn = mapTilesConfigured();
  const view = searchViewMode(new URLSearchParams(searchParams.toString()), mapsOn);
  // The criteria alone, so switching view is neither a new request nor a new search event.
  const criteriaKey = useMemo(() => criteriaToSearchParams(criteria).toString(), [criteria]);

  const applyCriteria = useCallback(
    (next: SearchCriteria) => {
      router.push(withSearchView(criteriaToSearchParams(next), view), { scroll: false });
    },
    [router, view],
  );

  const showAs = (next: SearchViewMode) =>
    router.push(withSearchView(criteriaToSearchParams(criteria), next), { scroll: false });

  const patch = useCallback(
    (changes: Partial<SearchCriteria>) => {
      // Any filter change returns to page 0; staying on page 7 of a narrower
      // result set is the classic way to land on an empty page.
      applyCriteria({ ...criteria, ...changes, page: undefined });
    },
    [criteria, applyCriteria],
  );

  // Organic results and the paid placements for the same query arrive
  // together, so promoted cards and the spotlight column never push results
  // that are already on screen (CLS). Promotion fails open: a slow or failed
  // serve call (2 s cap) just means no promoted cards.
  const {
    data: loaded,
    error,
    loading,
  } = useAsync(async () => {
    const promotedParams = searchPromotedParams(criteria);
    const [search, promoted] = await Promise.all([
      searchApi.search({ ...criteria, size: criteria.size ?? 24 }),
      promotedParams
        ? searchApi
            .promoted(promotedParams)
            .then((raw) => normalisePromoted(raw, criteria.listingType ?? null))
            .catch(() => null)
        : Promise.resolve(null),
    ]);
    return { search, promoted, key: criteriaKey };
  }, [criteriaKey]);
  const data = loaded?.search ?? null;

  const search = (next: SearchCriteria) => {
    rememberSearch(next);
    patch(next);
    setQueryDraft(null);
  };

  const submitQuery = (event: React.FormEvent) => {
    event.preventDefault();
    // The box shows the current text until it is edited.
    search({ ...criteria, q: (queryDraft ?? criteria.q)?.trim() || undefined });
  };

  const searchNearby = async () => {
    const point = await currentPoint(navigator.geolocation);
    // One id: pressing it again repeats the message rather than stacking it.
    if (!point) toast.info(NO_LOCATION, { id: "near-me" });
    else patch({ ...point, radiusKm: criteria.radiusKm ?? 5, sort: "DISTANCE" });
  };

  // Few or no homes (F-18): ask which filter to drop, which localities nearby
  // have some, and how far to widen the budget. Only then, and failing quietly.
  const fewResults = data !== null && data.results.totalElements < FEW_RESULTS;
  const { data: relaxations } = useAsync(
    () =>
      fewResults ? searchApi.relaxations(relaxationCriteria(criteria)) : Promise.resolve(null),
    [criteriaKey, fewResults],
  );
  const help =
    fewResults && relaxations ? (
      <NoResultsHelp relaxations={relaxations} criteria={criteria} mode="search" />
    ) : null;

  const facets = data?.facets ?? {};
  const activeFilters = countActiveFilters(criteria);
  const results = data?.results;

  // One `search` per distinct query that returned, not per render. The page
  // number is part of the query string, so paging also counts as a search.
  const query = criteriaKey;
  const total = results?.totalElements;
  // While the next query is in flight the previous results stay on screen, so
  // wait for this query's own answer: otherwise the old count is reported too.
  useEffect(() => {
    if (loading || total === undefined) return;
    track("search", searchEventParams(criteria, activeFilters, total));
    // criteria and activeFilters derive from the query string.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, total, loading]);

  const filterPanel = (idPrefix: string) => (
    <SearchFilters
      idPrefix={idPrefix}
      criteria={criteria}
      facets={facets}
      onChange={patch}
      onClear={() => applyCriteria({ q: criteria.q })}
    />
  );

  // A page past the end (an old link, or results that shrank) has no rows but
  // a non-zero total. That is not "nothing matches".
  const pastTheEnd =
    results !== undefined && results.content.length === 0 && results.totalElements > 0;

  const promoted = layoutSearchPromoted(loaded?.promoted ?? null, results?.content.length ?? 0);
  const firstPage = (results?.page ?? 0) === 0;
  const pageHref = (page: number) => {
    // `page` is 1-based here; page 1 is the clean URL.
    const query = criteriaToSearchParams({ ...criteria, page: page > 1 ? page - 1 : undefined });
    const text = query.toString();
    return text ? `/search?${text}` : "/search";
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6">
      <h1 className="mb-4 text-xl font-semibold">{describeSearch(criteria, formatPrice)}</h1>

      {/* Query bar */}
      <form
        onSubmit={submitQuery}
        action="/search"
        className="relative mb-6 flex gap-2"
        role="search"
      >
        <SearchCombobox
          className="pl-9 md:h-8 pointer-coarse:h-11"
          value={queryDraft ?? criteria.q ?? ""}
          onValueChange={setQueryDraft}
          criteria={criteria}
          city={criteria.city}
          onSearch={search}
        >
          <SearchIcon className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        </SearchCombobox>
        <Button type="submit" className="h-11 md:h-8 pointer-coarse:h-11">
          Search
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-11 min-w-11 md:h-8 md:min-w-0 pointer-coarse:h-11"
          onClick={() => void searchNearby()}
          title="Search near me"
        >
          <Navigation className="size-4" />
          <span className="hidden sm:inline">Near me</span>
        </Button>
      </form>

      <div
        className={`grid gap-6 ${
          // The spotlight column exists only once the serve answer says there is a
          // spotlight, and it arrives with the results (W2-QA2-FE2-6). The filter
          // column keeps its width either way, so the results column never moves:
          // only its right edge does, while new cards replace the old ones.
          promoted.spotlight
            ? "lg:grid-cols-[260px_minmax(0,1fr)_280px]"
            : "lg:grid-cols-[260px_minmax(0,1fr)]"
        }`}
      >
        <aside className="hidden lg:block">
          <div className="sticky top-20">{filterPanel("filters")}</div>
        </aside>

        <div className="@container min-w-0">
          {/* Result header */}
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <Sheet>
              <SheetTrigger asChild>
                <Button variant="outline" size="sm" className="lg:hidden">
                  <SlidersHorizontal className="size-4" />
                  Filters
                  {activeFilters > 0 && <Badge className="ml-1">{activeFilters}</Badge>}
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-80 overflow-y-auto p-6">
                <SheetHeader className="p-0">
                  <SheetTitle>Filters</SheetTitle>
                </SheetHeader>
                <div className="mt-4">{filterPanel("sheet-filters")}</div>
              </SheetContent>
            </Sheet>

            <div className="flex-1 text-sm text-muted-foreground">
              {loading && !data ? (
                "Searching…"
              ) : results ? (
                <span className="flex flex-wrap items-center gap-2">
                  <strong className="text-foreground">{formatNumber(results.totalElements)}</strong>
                  {results.totalElements === 1 ? "listing" : "listings"}
                </span>
              ) : null}
            </div>

            {/* Signed in: name it and pick how often. Signed out: "Get alerts"
                signs in and comes back with the alert saved (fe1, F-18). */}
            {user ? (
              <SaveSearchDialog criteria={criteria}>
                <Button variant="outline" size="sm">
                  <Bookmark className="size-4" />
                  Save search
                </Button>
              </SaveSearchDialog>
            ) : (
              <GetAlertsButton criteria={criteria} source="search" />
            )}

            {mapsOn && (
              <FilterTabs
                label="Show results as"
                options={VIEW_OPTIONS}
                value={view}
                onChange={showAs}
              />
            )}

            <Select
              value={criteria.sort ?? (criteria.q ? "RELEVANCE" : "NEWEST")}
              onValueChange={(value) => patch({ sort: value as SortOption })}
            >
              <SelectTrigger size="sm" className="w-[170px]" aria-label="Sort results">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SORT_OPTIONS.filter(
                  // Distance sorting is meaningless without a point to measure from.
                  (option) => option !== "DISTANCE" || criteria.lat !== undefined,
                ).map((option) => (
                  <SelectItem key={option} value={option}>
                    {SORT_LABELS[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Price stats from the aggregation. Only for rent or sale, never
              both: a monthly rent and a sale price averaged together mean
              nothing. The middle figure is a mean, so it says so. */}
          {criteria.listingType && data?.priceStats?.min != null && data?.priceStats && (
            <div className="mb-4 flex flex-wrap gap-4 rounded-lg border bg-muted/30 px-4 py-2 text-xs text-muted-foreground">
              <span>Low {formatPrice(data.priceStats.min)}</span>
              <span>Average {formatPrice(data.priceStats.avg)}</span>
              <span>High {formatPrice(data.priceStats.max)}</span>
            </div>
          )}

          {criteria.lat !== undefined && (
            <div className="mb-4 flex items-center gap-2 text-xs text-muted-foreground">
              <MapPin className="size-3" />
              Within {criteria.radiusKm ?? 5} km of your point
              <Button
                variant="ghost"
                size="sm"
                className="h-auto p-1 text-xs"
                onClick={() =>
                  patch({ lat: undefined, lon: undefined, radiusKm: undefined, sort: undefined })
                }
              >
                clear
              </Button>
            </div>
          )}

          {error && (
            <Alert variant="destructive" className="mb-4">
              <AlertTitle>Search failed</AlertTitle>
              <AlertDescription>{error.userMessage}</AlertDescription>
            </Alert>
          )}

          {/* Results */}
          {view === "map" ? (
            // fe1's map (FE1-21) draws pins or clusters for these criteria;
            // selecting one opens its card there. Isolated, or its layers cover the suggestions.
            <div className="isolate h-[70vh] min-h-96 overflow-hidden rounded-lg border" data-search-map>
              <SearchMap params={criteria} />
            </div>
          ) : loading && !data ? (
            <ResultGrid>
              {Array.from({ length: 6 }, (_, index) => (
                <PropertyCardSkeleton key={index} />
              ))}
            </ResultGrid>
          ) : results && results.content.length > 0 ? (
            // Keyed by the search that produced them: a new answer mounts new
            // cards rather than moving the old ones when the spotlight column
            // comes or goes (a moved card is a layout shift; a new one is not).
            <Fragment key={loaded?.key}>
              {/* Once per page with promoted homes (PL-4, W2-QA2-FE2-1): the chip
                  sits inside each card's link, so the explanation is its own button. */}
              {(promoted.above.length > 0 || promoted.third || promoted.spotlight) && (
                <div className="mb-1 flex justify-end">
                  <AboutPromotedListings />
                </div>
              )}
              {(promoted.above.length > 0 || promoted.third) && (
                <section aria-label="Promoted homes" className="mb-4">
                  <ResultGrid>
                    {promoted.above.map((item) => (
                      <PromotedSlot
                        key={item.impressionToken}
                        item={item}
                        position={item.position}
                        listName="search_results"
                      />
                    ))}
                    {promoted.third && (
                      <div className="hidden md:block">
                        <PromotedSlot
                          item={promoted.third}
                          position={promoted.third.position}
                          listName="search_results"
                        />
                      </div>
                    )}
                  </ResultGrid>
                </section>
              )}

              <ResultGrid>
                {results.content.map((property, index) => (
                  <Fragment key={property.id}>
                    <PropertyCard
                      summary={property}
                      position={results.page * results.size + index}
                      listName="search_results"
                      priority={firstPage && index < 2 && promoted.above.length === 0}
                    />
                    {promoted.third && index + 1 === promoted.thirdAfter && (
                      <div className="md:hidden">
                        <PromotedSlot
                          item={promoted.third}
                          position={promoted.third.position}
                          listName="search_results"
                        />
                      </div>
                    )}
                    {promoted.spotlight && index + 1 === promoted.spotlightAfter && (
                      <div className="lg:hidden">
                        <PromotedSlot
                          item={promoted.spotlight}
                          position={promoted.spotlight.position}
                          listName="search_results"
                          variant="spotlight"
                        />
                      </div>
                    )}
                  </Fragment>
                ))}
              </ResultGrid>

              {help && <div className="mt-6">{help}</div>}

              <Pager
                className="mt-8"
                page={results.page + 1}
                total={results.totalPages}
                hrefFor={pageHref}
              />
            </Fragment>
          ) : pastTheEnd ? (
            <div className="rounded-lg border border-dashed py-16 text-center">
              <p className="font-medium">There is no page {(criteria.page ?? 0) + 1}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                These filters have {results.totalPages}{" "}
                {results.totalPages === 1 ? "page" : "pages"} of results.
              </p>
              <Button
                variant="outline"
                size="sm"
                className="mt-4"
                onClick={() => applyCriteria({ ...criteria, page: undefined })}
              >
                Go to the first page
              </Button>
            </div>
          ) : (
            !error && (
              <div className="space-y-6">
                <div className="rounded-lg border border-dashed py-16 text-center">
                  <p className="font-medium">No listings match those filters</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Try widening your budget or removing a filter, or clear everything and start
                    again.
                  </p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        track("empty_state_action", { action: "search_clear_filters" });
                        applyCriteria({});
                      }}
                    >
                      Clear everything
                    </Button>
                    {!user && <GetAlertsButton criteria={criteria} source="no_results" />}
                  </div>
                </div>
                {help}
              </div>
            )
          )}
        </div>

        {promoted.spotlight && (
          <aside aria-label="Promoted home" className="hidden lg:block">
            <div className="sticky top-20">
              <PromotedSlot
                item={promoted.spotlight}
                position={promoted.spotlight.position}
                listName="search_results"
                variant="spotlight"
              />
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

/** Below this many results the search asks for relaxations (F-18). */
const FEW_RESULTS = 5;

/** The search itself, without paging or order: relaxations count matches. */
function relaxationCriteria(criteria: SearchCriteria): SearchCriteria {
  return { ...criteria, page: undefined, size: undefined, sort: undefined };
}

function ResultGrid({ children }: { children: React.ReactNode }) {
  // Sized by the results column, not the window, so the spotlight column
  // narrows the grid instead of squeezing three cards into it.
  return <div className="grid gap-4 @lg:grid-cols-2 @4xl:grid-cols-3">{children}</div>;
}
