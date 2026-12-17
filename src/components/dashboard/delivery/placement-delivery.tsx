import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import type { PlacementDelivery } from "@/lib/api/types";
import { formatDate } from "@/lib/format";
import { PLACEMENT_STATUS_LABELS, formatCtr, reviewHoldNote, whySoFew } from "@/lib/delivery";

import { DailyChart, DailyTable } from "./daily-chart";

/** What one placement delivered: where, when, and the counted figures. */
export function PlacementDeliveryCard({
  placement,
  compact = false,
  actions,
}: {
  placement: PlacementDelivery;
  /** The dashboard's "Your boosts" list: figures only, no chart. */
  compact?: boolean;
  /** Move / End buttons for a live boost. */
  actions?: ReactNode;
}) {
  const figures: { label: string; value: string }[] = [
    { label: "Impressions", value: placement.impressions.toLocaleString("en-IN") },
    { label: "Clicks", value: placement.clicks.toLocaleString("en-IN") },
    { label: "Click rate", value: formatCtr(placement.ctr) },
    { label: "Enquiries", value: placement.leads.toLocaleString("en-IN") },
  ];
  if (placement.surface === "ALERT_EMAIL" && placement.sends !== undefined) {
    figures.push({ label: "Sent in alerts", value: placement.sends.toLocaleString("en-IN") });
  }
  const note = whySoFew(placement);
  const paused = placement.status === "LIVE" ? reviewHoldNote(placement.pausedFrom) : null;

  return (
    <section
      className="@container space-y-3 rounded-lg border p-3"
      aria-label={`${placement.surfaceName}, ${placement.scopeName}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-medium">{placement.surfaceName}</h3>
          <p className="text-xs text-muted-foreground">
            {placement.scopeName} · {formatDate(placement.startsOn)} to{" "}
            {formatDate(placement.endsOn)}
          </p>
        </div>
        <Badge variant={placement.status === "LIVE" ? "default" : "secondary"}>
          {PLACEMENT_STATUS_LABELS[placement.status] ?? placement.status}
        </Badge>
      </div>

      <dl className="grid grid-cols-2 gap-3 @md:grid-cols-4">
        {figures.map((figure) => (
          <div key={figure.label}>
            <dt className="text-xs text-muted-foreground">{figure.label}</dt>
            <dd className="text-lg font-semibold tabular-nums">{figure.value}</dd>
          </div>
        ))}
      </dl>
      {placement.surface === "ALERT_EMAIL" && placement.sends !== undefined && (
        <p className="text-xs text-muted-foreground">
          Sent in {placement.sends.toLocaleString("en-IN")} alert
          {placement.sends === 1 ? "" : "s"} to people whose saved search matches this home.
        </p>
      )}

      {paused && (
        <p className="rounded-md bg-muted p-2 text-xs" data-review-hold>
          {paused}
        </p>
      )}
      {note && <p className="rounded-md bg-muted p-2 text-xs">{note}</p>}
      {actions}

      {!compact && (
        <>
          <DailyChart
            days={placement.days}
            label={`Impressions per day for ${placement.surfaceName}`}
          />
          <DailyTable days={placement.days} />
        </>
      )}
    </section>
  );
}
