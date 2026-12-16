"use client";

import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api/client";
import { adminApi } from "@/lib/api/endpoints";
import type { ModerationQueueItem } from "@/lib/api/types";
import { humanise } from "@/lib/format";
import { clocks, elapsed, flagLabel } from "@/lib/moderation";
import { REPORT_REASON_LABELS } from "@/lib/report";

import {
  ListingActionDialog,
  SellerActionDialog,
  type ListingAction,
  type SellerAction,
} from "./action-dialogs";

/** One listing in a queue: why it is here, its clocks, and what can be done. */
export function QueueItem({
  item,
  now,
  onChanged,
}: {
  item: ModerationQueueItem;
  now: number;
  onChanged: () => void;
}) {
  const [listingAction, setListingAction] = useState<ListingAction | null>(null);
  const [sellerAction, setSellerAction] = useState<SellerAction | null>(null);
  const [acknowledging, setAcknowledging] = useState(false);
  const { listing, seller } = item;
  const time = clocks(item, now);
  const closed = listing.status === "ARCHIVED";

  async function acknowledge() {
    setAcknowledging(true);
    try {
      await adminApi.acknowledge(listing.id);
      toast.success("Acknowledged");
      onChanged();
    } catch (caught) {
      if (!(caught instanceof ApiError && caught.isSessionExpired)) {
        toast.error(caught instanceof ApiError ? caught.userMessage : "Could not acknowledge");
      }
    } finally {
      setAcknowledging(false);
    }
  }

  return (
    <li className="space-y-3 rounded-lg border p-4" data-overdue={time.overdue || undefined}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <Link
            href={`/admin/listings/${listing.id}`}
            className="font-medium underline-offset-4 hover:underline"
          >
            {listing.title}
          </Link>
          <p className="text-xs text-muted-foreground">
            {listing.ref} · {listing.city} · {humanise(listing.status)}
            {seller && ` · ${seller.displayName} (${humanise(seller.sellerType ?? "unknown")})`}
            {seller?.firstListedAt && ` · first listed ${elapsed(seller.firstListedAt, now)} ago`}
          </p>
        </div>
        <div className="flex flex-wrap gap-1">
          {time.overdue && <Badge variant="destructive">Overdue</Badge>}
          {item.openReports > 0 && (
            <Badge variant="secondary">
              {item.openReports} open report{item.openReports === 1 ? "" : "s"}
            </Badge>
          )}
        </div>
      </div>

      {item.reasons.length > 0 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {item.reasons.map(({ reason, count }) => (
            <li key={reason}>
              {REPORT_REASON_LABELS[reason] ?? humanise(reason)}{" "}
              <span className="text-muted-foreground">× {count}</span>
            </li>
          ))}
        </ul>
      )}
      {item.flags.length > 0 && (
        <ul className="space-y-1 text-sm">
          {item.flags.map((flag) => (
            <li key={flag.code}>
              <span className="font-medium">{flagLabel(flag.code)}</span>
              {flag.detail && <span className="text-muted-foreground"> — {flag.detail}</span>}
            </li>
          ))}
        </ul>
      )}

      {(time.age || time.ack || time.resolve) && (
        <p
          className={`text-xs ${time.overdue ? "font-medium text-destructive" : "text-muted-foreground"}`}
        >
          {[time.age, time.ack, time.resolve].filter(Boolean).join(" · ")}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {!item.acknowledgedAt && item.openReports > 0 && (
          <Button
            size="sm"
            variant="outline"
            disabled={acknowledging}
            onClick={() => void acknowledge()}
          >
            {acknowledging ? "Acknowledging…" : "Acknowledge"}
          </Button>
        )}
        {closed ? (
          <Button size="sm" variant="outline" onClick={() => setListingAction("restore")}>
            Restore
          </Button>
        ) : (
          <Button size="sm" variant="destructive" onClick={() => setListingAction("takedown")}>
            Take down
          </Button>
        )}
        {item.openReports > 0 && (
          <Button size="sm" variant="outline" onClick={() => setListingAction("dismiss")}>
            Dismiss reports
          </Button>
        )}
        {seller && (
          <>
            <Button size="sm" variant="outline" onClick={() => setSellerAction("relabel")}>
              Change seller type
            </Button>
            <Button size="sm" variant="outline" onClick={() => setSellerAction("deactivate")}>
              Deactivate seller
            </Button>
          </>
        )}
        <Button size="sm" variant="ghost" asChild>
          <Link href={`/admin/listings/${listing.id}`}>Audit log</Link>
        </Button>
      </div>

      <ListingActionDialog
        action={listingAction}
        listing={{ id: listing.id, title: listing.title }}
        onClose={() => setListingAction(null)}
        onDone={onChanged}
      />
      {seller && (
        <SellerActionDialog
          action={sellerAction}
          seller={seller}
          onClose={() => setSellerAction(null)}
          onDone={onChanged}
        />
      )}
    </li>
  );
}
