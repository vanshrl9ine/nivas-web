"use client";

import Link from "next/link";
import { Columns3, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { ListingCardTile } from "@/components/listing-card-tile";
import { EmptyState } from "@/components/empty-state";
import { RequireAuth } from "@/components/require-auth";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toastApiError } from "@/lib/api/toast-error";
import { shortlistApi } from "@/lib/api/endpoints";
import type { ListingCard } from "@/lib/api/types";
import { MAX_COMPARE, MIN_COMPARE, compareHref } from "@/lib/compare";
import { formatRelative } from "@/lib/format";
import { useAsync } from "@/lib/use-async";

export default function ShortlistPage() {
  return (
    <RequireAuth>
      <ShortlistView />
    </RequireAuth>
  );
}

function ShortlistView() {
  const { data, error, loading, reload } = useAsync(() => shortlistApi.list(), []);

  async function remove(propertyId: string) {
    try {
      await shortlistApi.remove(propertyId);
      toast.success("Removed from your shortlist");
      reload();
    } catch (caught) {
      toastApiError(caught, "Could not remove that listing");
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold">Shortlist</h1>
        <p className="text-sm text-muted-foreground">
          Homes you saved, newest first. One that has since been sold or rented stays here, marked,
          so you know what happened to it.
        </p>
      </div>

      {error && (
        <Alert variant="destructive" className="mb-4">
          <AlertTitle>Could not load your shortlist</AlertTitle>
          <AlertDescription>{error.userMessage}</AlertDescription>
        </Alert>
      )}

      {loading && !data ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }, (_, index) => (
            <Skeleton key={index} className="h-72 w-full" />
          ))}
        </div>
      ) : data && data.length > 0 ? (
        <>
          <CompareLink homes={data.map((entry) => entry.listing)} />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.map((entry) => (
              <ListingCardTile key={entry.listing.id} listing={entry.listing}>
                <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="min-w-0 truncate">
                    {entry.note ? `“${entry.note}” · ` : ""}saved {formatRelative(entry.savedAt)}
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => void remove(entry.listing.id)}
                    aria-label="Remove from shortlist"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </ListingCardTile>
            ))}
          </div>
        </>
      ) : (
        <EmptyState
          title="Nothing saved yet"
          action={{ href: "/search", label: "Find homes to shortlist", name: "shortlist_search" }}
        >
          Tap the heart on any home to keep it here. We&apos;ll mark it if the price drops or it is
          rented or sold, so you&apos;re never chasing a home that has gone.
        </EmptyState>
      )}

      <SentEnquiries />
    </div>
  );
}

/** Compare homes (F-38): offered once two shortlisted homes are still on the market. */
function CompareLink({ homes }: { homes: ListingCard[] }) {
  const available = homes.filter((home) => home.available).map((home) => home.id);
  if (available.length < MIN_COMPARE) return null;
  return (
    <div className="mb-4 flex justify-end">
      <Button asChild variant="outline" size="sm">
        <Link href={compareHref(available)}>
          <Columns3 className="size-4" />
          Compare {Math.min(available.length, MAX_COMPARE)} homes
        </Link>
      </Button>
    </div>
  );
}

/** Enquiries moved to their own page (F-16); a pointer keeps them findable from here. */
function SentEnquiries() {
  return (
    <p className="mt-10 text-sm text-muted-foreground">
      Looking for homes you asked about?{" "}
      <Link href="/enquiries" className="font-medium text-foreground underline underline-offset-4">
        See my enquiries
      </Link>
    </p>
  );
}
