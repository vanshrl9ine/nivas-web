"use client";

import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { leadApi } from "@/lib/api/endpoints";
import { formatMinutes, formatNumber } from "@/lib/format";
import { useAsync } from "@/lib/use-async";

/**
 * The seller's response-time card. Median rather than mean is the backend's
 * choice: one lead answered after a holiday would otherwise misdescribe how
 * quickly this seller usually replies.
 *
 * @param version bump to re-read after something changes a lead
 */
export function LeadStatsCard({ version }: { version: number }) {
  const { data, error } = useAsync(() => leadApi.stats(), [version]);

  // Stats are a summary over the inbox below; failing to load them should not
  // take the page with it.
  if (error) return null;

  if (!data) {
    return <Skeleton className="mb-6 h-24 w-full" />;
  }

  const figures = [
    { label: "Enquiries", value: formatNumber(data.total) },
    { label: "Still new", value: formatNumber(data.newCount) },
    { label: "Response rate", value: `${data.responseRatePercent}%` },
    { label: "Median first reply", value: formatMinutes(data.medianFirstResponseMinutes) },
  ];

  return (
    <Card className="mb-6">
      <CardContent className="p-4">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {figures.map((figure) => (
            <div key={figure.label}>
              <div className="text-xs text-muted-foreground">{figure.label}</div>
              <div className="text-xl font-semibold">{figure.value}</div>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          Last {data.windowDays} days. A status change or a note counts as a reply.
        </p>
      </CardContent>
    </Card>
  );
}
