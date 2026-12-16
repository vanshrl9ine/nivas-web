"use client";

import Link from "next/link";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";

import { ListingCardTile } from "@/components/listing-card-tile";
import { RequireAuth } from "@/components/require-auth";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toastApiError } from "@/lib/api/toast-error";
import { leadApi, shortlistApi } from "@/lib/api/endpoints";
import { formatDate, formatRelative } from "@/lib/format";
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
      ) : (
        <div className="rounded-lg border border-dashed py-16 text-center">
          <p className="font-medium">Nothing saved yet</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Use &ldquo;Save&rdquo; on a listing to keep it here.
          </p>
          <Button asChild className="mt-4">
            <Link href="/search">Start searching</Link>
          </Button>
        </div>
      )}

      <SentEnquiries />
    </div>
  );
}

/**
 * What the seeker has asked about, so a reload or a new device does not make
 * an enquiry look unsent. Quiet when empty or when it fails to load.
 */
function SentEnquiries() {
  const { data } = useAsync(() => leadApi.sent(0, 10), []);
  if (!data || data.content.length === 0) return null;

  return (
    <section className="mt-10" aria-labelledby="sent-enquiries">
      <h2 id="sent-enquiries" className="mb-3 text-lg font-semibold">
        Enquiries you have sent
      </h2>
      <ul className="divide-y rounded-lg border">
        {data.content.map((enquiry) => (
          <li key={enquiry.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 p-3 text-sm">
            <Link
              href={`/properties/${enquiry.propertyId}`}
              className="min-w-0 flex-1 truncate font-medium underline-offset-4 hover:underline"
            >
              {enquiry.propertyTitle}
            </Link>
            <span className="text-xs text-muted-foreground">{formatDate(enquiry.createdAt)}</span>
            {enquiry.message && (
              <p className="w-full truncate text-muted-foreground">{enquiry.message}</p>
            )}
          </li>
        ))}
      </ul>
      {data.totalElements > data.content.length && (
        <p className="mt-2 text-xs text-muted-foreground">
          Showing your {data.content.length} most recent of {data.totalElements}.
        </p>
      )}
    </section>
  );
}
