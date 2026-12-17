"use client";

import { useEffect, useRef, useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api/client";
import { billingApi } from "@/lib/api/endpoints";
import { track } from "@/lib/analytics";
import { deliveryCsvFilename } from "@/lib/delivery";
import { filenameFromContentDisposition, saveBlob } from "@/lib/download";
import { formatDateTime } from "@/lib/format";
import { useAsync } from "@/lib/use-async";

import { PlacementDeliveryCard } from "./placement-delivery";

export const FIGURES_UNAVAILABLE =
  "Figures are temporarily unavailable. Your boost keeps running; check back in a little while.";

/**
 * The "Delivery" panel on a paid order (F-08): each placement's surface,
 * scope, dates, status and counted figures, a daily chart and a CSV.
 */
export function DeliveryPanel({
  orderId,
  pausedFrom = {},
}: {
  orderId: string;
  /** From the order (`placements[].pausedFrom`, DEC-96), by placement id. */
  pausedFrom?: Readonly<Record<string, string | null>>;
}) {
  const { data, error, loading } = useAsync(() => billingApi.delivery(orderId), [orderId]);
  const [exporting, setExporting] = useState(false);

  // Once per placement per visit.
  const reported = useRef(new Set<string>());
  useEffect(() => {
    for (const placement of data?.placements ?? []) {
      if (reported.current.has(placement.placementId)) continue;
      reported.current.add(placement.placementId);
      track("placement_report_viewed", { order_id: orderId, surface: placement.surface });
    }
  }, [data, orderId]);

  async function exportCsv() {
    setExporting(true);
    try {
      const file = await billingApi.deliveryCsv(orderId);
      saveBlob(
        file.blob,
        filenameFromContentDisposition(file.contentDisposition, deliveryCsvFilename(orderId)),
      );
      track("placement_report_exported", { order_id: orderId });
    } catch (caught) {
      if (caught instanceof ApiError && caught.isSessionExpired) return;
      toast.error("Could not download the figures. Try again in a moment.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <Card className="print:hidden">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
        <div>
          <CardTitle className="text-base">Delivery</CardTitle>
          {data && (
            <p className="text-xs text-muted-foreground">
              Counted by Nivas, updated at least hourly. Last updated{" "}
              {formatDateTime(data.refreshedAt)}.
            </p>
          )}
        </div>
        {data && data.placements.length > 0 && (
          <Button variant="outline" size="sm" disabled={exporting} onClick={() => void exportCsv()}>
            <Download className="size-4" />
            {exporting ? "Preparing…" : "Download CSV"}
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        {error && !data ? (
          <Alert>
            <AlertTitle>Figures unavailable</AlertTitle>
            <AlertDescription>{FIGURES_UNAVAILABLE}</AlertDescription>
          </Alert>
        ) : loading && !data ? (
          <Skeleton className="h-40 w-full" />
        ) : data && data.placements.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Figures appear here once the promotion starts.
          </p>
        ) : (
          data?.placements.map((placement) => (
            <PlacementDeliveryCard
              key={placement.placementId}
              placement={{
                ...placement,
                pausedFrom: placement.pausedFrom ?? pausedFrom[placement.placementId] ?? null,
              }}
            />
          ))
        )}
      </CardContent>
    </Card>
  );
}
