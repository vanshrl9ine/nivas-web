"use client";

import Link from "next/link";
import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ImageOff } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { compareApi, shortlistApi } from "@/lib/api/endpoints";
import type { CompareResponse, ListingCard } from "@/lib/api/types";
import { useAuth } from "@/lib/auth-context";
import { MAX_COMPARE, MIN_COMPARE, compareHref, compareIds, compareRows } from "@/lib/compare";
import { formatBedrooms } from "@/lib/format";
import { listingPath } from "@/lib/seo/urls";
import { useAsync } from "@/lib/use-async";
import { cn } from "@/lib/utils";

export default function ComparePage() {
  // useSearchParams needs a Suspense boundary on a prerendered page.
  return (
    <Suspense>
      <CompareView />
    </Suspense>
  );
}

/** Compare homes (F-38): 2 to 4 homes side by side, chosen from the shortlist. */
function CompareView() {
  const router = useRouter();
  const ids = compareIds(useSearchParams().get("ids"));
  const { user } = useAuth();

  const choose = (next: string[]) =>
    router.replace(next.length > 0 ? compareHref(next) : "/compare", { scroll: false });

  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <h1 className="text-2xl font-semibold">Compare homes</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Up to {MAX_COMPARE} homes side by side. Rows where they differ are highlighted.
      </p>

      {user ? (
        <ShortlistPicker selected={ids} onChange={choose} />
      ) : (
        <p className="mt-4 text-sm">
          <Link href="/login?next=/compare" className="font-medium underline underline-offset-4">
            Sign in
          </Link>{" "}
          to pick homes from your shortlist.
        </p>
      )}

      {ids.length >= MIN_COMPARE ? (
        <CompareTable ids={ids} />
      ) : (
        <p className="mt-8 rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">
          Choose at least {MIN_COMPARE} homes to compare.
        </p>
      )}
    </div>
  );
}

function ShortlistPicker({
  selected,
  onChange,
}: {
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  const { data, loading } = useAsync(() => shortlistApi.list(), []);
  if (loading && !data) return <Skeleton className="mt-4 h-10 w-full" />;
  // Homes that have gone off the market can't be compared.
  const homes = (data ?? []).map((entry) => entry.listing).filter((listing) => listing.available);
  if (homes.length === 0) {
    return (
      <p className="mt-4 text-sm">
        Your shortlist has no homes to compare yet.{" "}
        <Link href="/search" className="font-medium underline underline-offset-4">
          Find homes
        </Link>
      </p>
    );
  }
  const full = selected.length >= MAX_COMPARE;
  return (
    <fieldset className="mt-4 rounded-lg border p-3">
      <legend className="px-1 text-sm font-medium">
        From your shortlist ({selected.length} of {MAX_COMPARE})
      </legend>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        {homes.map((home) => {
          const checked = selected.includes(home.id);
          const id = `compare-${home.id}`;
          return (
            <label key={home.id} htmlFor={id} className="flex items-center gap-2 text-sm">
              <Checkbox
                id={id}
                checked={checked}
                disabled={!checked && full}
                onCheckedChange={(value) =>
                  onChange(
                    value === true
                      ? [...selected, home.id]
                      : selected.filter((entry) => entry !== home.id),
                  )
                }
              />
              {shortName(home)}
            </label>
          );
        })}
      </div>
      {full && (
        <p className="mt-2 text-xs text-muted-foreground">
          That&apos;s {MAX_COMPARE}. Untick one to add another.
        </p>
      )}
    </fieldset>
  );
}

function shortName(home: ListingCard): string {
  const parts = [formatBedrooms(home.bedrooms), home.localityName].filter(
    (part) => part && part !== "—",
  );
  return parts.length > 0 ? parts.join(" · ") : (home.title ?? "Home");
}

function CompareTable({ ids }: { ids: string[] }) {
  const { data, error, loading } = useAsync(() => compareApi.compare(ids), [ids.join(",")]);

  if (loading && !data) return <Skeleton className="mt-8 h-96 w-full" />;
  if (error) {
    return (
      <Alert variant="destructive" className="mt-8">
        <AlertTitle>Could not compare these homes</AlertTitle>
        <AlertDescription>
          {error.code === "listing_not_found"
            ? "One of them is no longer on Nivas. Untick it and try again."
            : error.userMessage}
        </AlertDescription>
      </Alert>
    );
  }
  if (!data) return null;
  return <Table data={data} />;
}

function Table({ data }: { data: CompareResponse }) {
  const rows = compareRows(data);
  const differing = rows.filter((row) => row.differs).length;
  return (
    <div className="mt-8 overflow-x-auto">
      <p className="mb-3 text-sm text-muted-foreground" role="status">
        {differing === 0
          ? "These homes match on everything below."
          : `They differ on ${differing} ${differing === 1 ? "thing" : "things"}.`}
      </p>
      <table className="w-full min-w-[640px] table-fixed border-collapse text-sm">
        <caption className="sr-only">The homes compared, one per column</caption>
        <thead>
          <tr>
            <td className="w-36" />
            {data.listings.map((listing) => (
              <th key={listing.id} scope="col" className="p-2 text-left align-top font-normal">
                <div className="aspect-video overflow-hidden rounded-md bg-muted">
                  {listing.coverImageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={listing.coverImageUrl}
                      alt=""
                      className="size-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <div className="flex size-full items-center justify-center text-muted-foreground">
                      <ImageOff className="size-6" aria-hidden />
                    </div>
                  )}
                </div>
                <Link
                  href={listingPath(listing)}
                  className="mt-2 line-clamp-2 block font-medium underline-offset-4 hover:underline"
                >
                  {listing.title ?? "Home"}
                </Link>
                {!listing.available && (
                  <Badge variant="secondary" className="mt-1">
                    No longer available
                  </Badge>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.label}
              className={cn("border-t", row.differs && "bg-amber-50 dark:bg-amber-950/30")}
              data-differs={row.differs || undefined}
            >
              <th scope="row" className="p-2 text-left align-top font-medium">
                {row.label}
                {row.differs && <span className="sr-only"> (differs)</span>}
              </th>
              {row.values.map((value, index) => (
                <td key={data.listings[index]?.id ?? index} className="p-2 align-top">
                  {value}
                </td>
              ))}
            </tr>
          ))}
          <tr className="border-t">
            <td />
            {data.listings.map((listing) => (
              <td key={listing.id} className="p-2">
                <Button asChild size="sm" variant="outline">
                  <Link href={listingPath(listing)}>View home</Link>
                </Button>
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}
