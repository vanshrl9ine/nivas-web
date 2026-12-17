"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { placementApi } from "@/lib/api/endpoints";
import { paidPlansEnabled } from "@/lib/paid-plans";
import { useAsync } from "@/lib/use-async";

import { BoostActions } from "./boost-actions";
import { FIGURES_UNAVAILABLE } from "./delivery-panel";
import { PlacementDeliveryCard } from "./placement-delivery";

/**
 * "Your boosts" (F-08): every placement the seller has bought, live ones
 * first, with what each delivered. Left out entirely for a seller with none,
 * with paid plans off, and when the list can't be loaded and no earlier load
 * showed a boost (W1-FE2-7): an error must not tell every seller that "your
 * boost keeps running".
 */
export function YourBoosts(props: { listingId?: string; className?: string }) {
  if (!paidPlansEnabled()) return null;
  return <BoostList {...props} />;
}

function BoostList({ listingId, className = "mb-6" }: { listingId?: string; className?: string }) {
  const { data, error, loading, reload } = useAsync(
    () => placementApi.mine(listingId),
    [listingId],
  );

  if (loading && !data) return <Skeleton className={`${className} h-24 w-full`} />;
  // Nothing to say without a boost we know of, failed load or not.
  if (!data || data.length === 0) return null;

  const placements = [...(data ?? [])].sort(
    (a, b) =>
      Number(b.status === "LIVE") - Number(a.status === "LIVE") ||
      b.startsOn.localeCompare(a.startsOn),
  );

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="text-base">Your boosts</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {error ? (
          <p className="text-sm text-muted-foreground">{FIGURES_UNAVAILABLE}</p>
        ) : (
          placements.map((placement) => (
            <PlacementDeliveryCard
              key={placement.placementId}
              placement={placement}
              compact
              actions={<BoostActions placement={placement} onDone={reload} />}
            />
          ))
        )}
      </CardContent>
    </Card>
  );
}
