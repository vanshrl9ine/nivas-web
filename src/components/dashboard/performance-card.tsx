"use client";

import Link from "next/link";

import { YourBoosts } from "@/components/dashboard/delivery/your-boosts";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { analyticsApi } from "@/lib/api/endpoints";
import { formatNumber } from "@/lib/format";
import { describeComparison, formatConversion } from "@/lib/performance";
import { useAsync } from "@/lib/use-async";

const DAYS = 30;
/** Enough to act on without turning the card into a second listing table. */
const ATTENTION_SHOWN = 3;

/**
 * How the seller's listings did over the last 30 days, against the 30 before
 * (PM-12). A summary over the list below: if analytics is down the card is
 * left out and the page carries on, like the enquiries stats card.
 */
export function PerformanceCard() {
  const { data, error } = useAsync(() => analyticsApi.overview(DAYS), []);

  // Boosts come from their own call, so they show even when analytics is down.
  if (error) return <YourBoosts />;
  if (!data) return <Skeleton className="mb-6 h-32 w-full" />;

  const figures = [
    {
      label: "Views",
      value: formatNumber(data.viewsInPeriod),
      note: describeComparison(
        data.viewsInPeriod,
        data.viewsInPreviousPeriod,
        data.viewsChangePercent,
      ),
    },
    {
      label: "Enquiries",
      value: formatNumber(data.leadsInPeriod),
      note: describeComparison(
        data.leadsInPeriod,
        data.leadsInPreviousPeriod,
        data.leadsChangePercent,
      ),
    },
    {
      label: "Enquiries per 100 views",
      value: formatConversion(data.conversionPer100Views),
      note: data.conversionPer100Views === null ? "No views yet" : "Across all your listings",
    },
  ];
  const attention = data.needsAttention.slice(0, ATTENTION_SHOWN);

  return (
    <>
      <Card className="mb-6">
        <CardContent className="p-4">
          <h2 className="mb-3 text-sm font-medium">Last {DAYS} days</h2>
          <dl className="grid gap-4 sm:grid-cols-3">
            {figures.map((figure) => (
              <div key={figure.label}>
                <dt className="text-xs text-muted-foreground">{figure.label}</dt>
                <dd className="text-xl font-semibold">{figure.value}</dd>
                <dd className="text-xs text-muted-foreground">{figure.note}</dd>
              </div>
            ))}
          </dl>
          {attention.length > 0 && (
            <div className="mt-4 border-t pt-3">
              <h3 className="text-xs font-medium text-muted-foreground">
                Needs attention: few views or no enquiries
              </h3>
              <ul className="mt-1 space-y-1 text-sm">
                {attention.map((listing) => (
                  <li key={listing.propertyId} className="flex flex-wrap justify-between gap-x-3">
                    <Link
                      href={`/dashboard/listings/${listing.propertyId}`}
                      className="min-w-0 truncate underline-offset-4 hover:underline"
                    >
                      {listing.title}
                    </Link>
                    <span className="text-xs text-muted-foreground">
                      {formatNumber(listing.views)} views · {formatNumber(listing.leads)} enquiries
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </CardContent>
      </Card>
      <YourBoosts />
    </>
  );
}
