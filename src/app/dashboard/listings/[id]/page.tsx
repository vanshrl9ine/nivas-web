"use client";

import Link from "next/link";
import { use, useState } from "react";
import { ExternalLink, RefreshCw, RotateCcw } from "lucide-react";

import { ListingForm } from "@/components/listing-form";
import { CloseListingDialog } from "@/components/listing/close-listing-dialog";
import { ExpiryNote } from "@/components/listing/expiry-note";
import { ListingQualityCard } from "@/components/listing/listing-quality-card";
import { YourBoosts } from "@/components/dashboard/delivery/your-boosts";
import { useListingActions } from "@/components/listing/use-listing-actions";
import { RequireAuth } from "@/components/require-auth";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { propertyApi } from "@/lib/api/endpoints";
import type { PropertyDetailResponse } from "@/lib/api/types";
import { formatDate } from "@/lib/format";
import { editListingErrorCopy, editListingHeading } from "@/lib/edit-listing";
import { canRefresh, canRepost, closeTargets, isClosed } from "@/lib/listing-lifecycle";
import { useAsync } from "@/lib/use-async";

export default function EditListingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);

  return (
    <RequireAuth ownerOnly>
      <EditView id={id} />
    </RequireAuth>
  );
}

function EditView({ id }: { id: string }) {
  // The owner endpoint, not the public one — it returns drafts, expired and
  // archived listings too, which is exactly what an edit screen needs.
  const {
    data: property,
    error,
    loading,
    reload,
  } = useAsync(() => propertyApi.getForOwner(id), [id]);

  if (loading && !property) {
    return (
      <div className="mx-auto max-w-5xl space-y-4 px-4 py-8">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (error && !property) {
    const copy = editListingErrorCopy(error);
    return (
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-8">
        <h1 className="text-2xl font-semibold">{copy.title}</h1>
        <p className="text-sm text-muted-foreground">{copy.body}</p>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href="/dashboard">See your listings</Link>
          </Button>
          {error.status !== 404 && error.status !== 403 && (
            <Button variant="ghost" onClick={reload}>
              Try again
            </Button>
          )}
        </div>
      </div>
    );
  }

  if (!property) return null;
  const closed = isClosed(property.status);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="mb-6 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold">{editListingHeading(property.status)}</h1>
          <StatusBadge status={property.status} />
        </div>
        <p className="text-sm text-muted-foreground">
          {property.status === "ACTIVE"
            ? "This listing is live. Saving a change that affects search re-indexes it automatically."
            : closed
              ? "This listing is closed. Its details are shown as they were; they can't be changed."
              : "This listing is not currently visible to searchers."}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <div className="order-2 min-w-0 lg:order-1">
          {/* A closed listing can't change (PM-SELLER-11): every control is disabled. */}
          <fieldset disabled={closed} className="min-w-0">
            <ListingForm existing={property} readOnly={closed} />
          </fieldset>
        </div>
        <aside className="order-1 space-y-6 lg:order-2">
          <LifecycleCard property={property} onChanged={reload} />
          <ListingQualityCard id={property.id} version={property.updatedAt} />
          <YourBoosts listingId={property.id} className="" />
        </aside>
      </div>
    </div>
  );
}

/** Where the listing is in its life, and the moves available from there. */
function LifecycleCard({
  property,
  onChanged,
}: {
  property: PropertyDetailResponse;
  onChanged: () => void;
}) {
  const [closeOpen, setCloseOpen] = useState(false);
  const { busyId, refresh, repost, changeStatus } = useListingActions(onChanged);
  const busy = busyId === property.id;
  const closable = closeTargets(property.status, property.listingType).length > 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Status</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div className="space-y-1 text-xs text-muted-foreground">
          <ExpiryNote status={property.status} expiresAt={property.expiresAt} />
          {property.publishedAt && <div>First published {formatDate(property.publishedAt)}</div>}
          {isClosed(property.status) && (
            <div>Closed listings cannot be put back on the market.</div>
          )}
        </div>

        <div className="flex flex-col gap-2">
          {canRefresh(property.status) && (
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => void refresh(property.id)}
            >
              <RefreshCw className="size-4" />
              Refresh — still available
            </Button>
          )}
          {canRepost(property.status) && (
            <Button size="sm" disabled={busy} onClick={() => void repost(property.id)}>
              <RotateCcw className="size-4" />
              Repost
            </Button>
          )}
          {property.status === "ACTIVE" && (
            <Button asChild variant="ghost" size="sm">
              <Link href={`/properties/${property.id}`}>
                <ExternalLink className="size-4" />
                View public page
              </Link>
            </Button>
          )}
          {closable && (
            <Button
              variant="ghost"
              size="sm"
              className="text-destructive"
              onClick={() => setCloseOpen(true)}
            >
              Close listing…
            </Button>
          )}
        </div>

        {canRefresh(property.status) && (
          <p className="text-xs text-muted-foreground">
            Refreshing confirms it is still available and resets the expiry. Once a day at most.
          </p>
        )}
      </CardContent>

      <CloseListingDialog
        listing={closeOpen ? property : null}
        onOpenChange={setCloseOpen}
        onConfirm={(target, reason) => changeStatus(property.id, target, reason)}
      />
    </Card>
  );
}
