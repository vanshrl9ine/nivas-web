"use client";

import Link from "next/link";
import { notFound } from "next/navigation";
import { use, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";

import { ListingActionDialog, type ListingAction } from "@/components/admin/action-dialogs";
import { AuditLog } from "@/components/admin/audit-log";
import { RequireAdmin } from "@/components/admin/require-admin";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api/client";
import { adminApi, propertyApi } from "@/lib/api/endpoints";
import { humanise } from "@/lib/format";
import { adminListingKey, isListingUuid } from "@/lib/admin-listing-id";
import { useAsync } from "@/lib/use-async";

export default function AdminListingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  // Only a listing UUID or ref; never decoded a second time (W1-FE2-2).
  const key = adminListingKey(id);
  if (!key) notFound();
  return (
    <RequireAdmin>
      <AdminListing id={key} />
    </RequireAdmin>
  );
}

/** One listing's moderation actions and its audit log (F-25). */
function AdminListing({ id }: { id: string }) {
  const [version, setVersion] = useState(0);
  const [action, setAction] = useState<ListingAction | null>(null);
  const [acknowledging, setAcknowledging] = useState(false);
  // The public view: gone (404/410) once a listing is taken down or closed.
  const { data: listing, error, loading } = useAsync(() => propertyApi.get(id), [id, version]);
  const refresh = () => setVersion((current) => current + 1);
  const live = listing?.status === "ACTIVE";
  const title = listing?.title ?? `Listing ${id}`;
  // Actions only ever go to a UUID: the one the API answered with, or the
  // segment itself when it is one (a taken-down listing the public view no
  // longer shows). A ref that no longer resolves gets no actions.
  const listingId =
    listing && isListingUuid(listing.id) ? listing.id : isListingUuid(id) ? id : null;

  async function acknowledge() {
    setAcknowledging(true);
    try {
      if (!listingId) return;
      await adminApi.acknowledge(listingId);
      toast.success("Acknowledged");
      refresh();
    } catch (caught) {
      if (!(caught instanceof ApiError && caught.isSessionExpired)) {
        toast.error(caught instanceof ApiError ? caught.userMessage : "Could not acknowledge");
      }
    } finally {
      setAcknowledging(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <Button asChild variant="ghost" size="sm">
        <Link href="/admin">
          <ArrowLeft className="size-4" />
          Moderation queues
        </Link>
      </Button>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {loading && !listing && !error ? <Skeleton className="h-5 w-64" /> : title}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          {listing ? (
            <p className="text-muted-foreground">
              {listing.ref ? `${listing.ref} · ` : ""}
              {listing.city} · {humanise(listing.status)}
            </p>
          ) : error ? (
            <p className="text-muted-foreground">
              Not on the public site ({error.status === 410 ? "taken down or closed" : "not found"}
              ).{listingId ? " Restore brings a taken-down listing back." : ""}
            </p>
          ) : null}
          {!listingId && !loading && (
            <p className="text-muted-foreground">
              Open it from a moderation queue, or look it up by its id, to act on it.
            </p>
          )}
          {listingId && (
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={acknowledging}
                onClick={() => void acknowledge()}
              >
                {acknowledging ? "Acknowledging…" : "Acknowledge reports"}
              </Button>
              {live ? (
                <Button size="sm" variant="destructive" onClick={() => setAction("takedown")}>
                  Take down
                </Button>
              ) : (
                <Button size="sm" variant="outline" onClick={() => setAction("restore")}>
                  Restore
                </Button>
              )}
              <Button size="sm" variant="outline" onClick={() => setAction("dismiss")}>
                Dismiss reports
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Audit log</CardTitle>
        </CardHeader>
        <CardContent>
          {listingId ? (
            <AuditLog listingId={listingId} version={version} />
          ) : (
            <p className="text-sm text-muted-foreground">
              No audit log without the listing&apos;s id.
            </p>
          )}
        </CardContent>
      </Card>

      {listingId && (
        <ListingActionDialog
          action={action}
          listing={{ id: listingId, title }}
          onClose={() => setAction(null)}
          onDone={refresh}
        />
      )}
    </div>
  );
}
