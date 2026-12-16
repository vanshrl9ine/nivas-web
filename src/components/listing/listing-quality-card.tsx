"use client";

import { Lightbulb } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { propertyApi } from "@/lib/api/endpoints";
import { useAsync } from "@/lib/use-async";
import { cn } from "@/lib/utils";

function barColour(score: number): string {
  if (score >= 80) return "bg-emerald-500";
  if (score >= 50) return "bg-amber-500";
  return "bg-red-500";
}

/**
 * The listing's quality score and what would raise it.
 *
 * The tips are the useful half: "add 3 more photos (+15)" gets a listing fixed
 * where a bare number gets ignored. Search does not rank by it (yet), so the
 * card promises only what completeness does: more enquiries.
 *
 * @param version changes whenever the listing is saved, so the score is
 *                re-read rather than left describing the previous version
 */
export function ListingQualityCard({ id, version }: { id: string; version?: string | null }) {
  const { data, error, loading } = useAsync(() => propertyApi.quality(id), [id, version]);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Listing quality</CardTitle>
        <CardDescription>Complete listings get more enquiries.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error.userMessage}</AlertDescription>
          </Alert>
        ) : loading && !data ? (
          <Skeleton className="h-24 w-full" />
        ) : data ? (
          <>
            <div className="space-y-2">
              <div className="flex items-baseline justify-between">
                <span className="text-3xl font-semibold">{data.score}</span>
                <span className="text-sm text-muted-foreground">out of 100</span>
              </div>
              <div
                className="h-2 overflow-hidden rounded-full bg-muted"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={data.score}
                aria-label="Listing quality score"
              >
                <div
                  className={cn("h-full rounded-full transition-all", barColour(data.score))}
                  style={{ width: `${Math.max(0, Math.min(100, data.score))}%` }}
                />
              </div>
            </div>

            {data.tips.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing left to improve.</p>
            ) : (
              <ul className="space-y-2">
                {data.tips.map((tip) => (
                  <li key={tip.code} className="flex items-start justify-between gap-3 text-sm">
                    <span className="flex items-start gap-2">
                      <Lightbulb className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                      {tip.advice}
                    </span>
                    <Badge variant="outline" className="shrink-0">
                      +{tip.points}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
