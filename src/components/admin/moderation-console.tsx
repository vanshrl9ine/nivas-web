"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { adminApi } from "@/lib/api/endpoints";
import type { ModerationQueueType } from "@/lib/api/types";
import { QUEUE_DESCRIPTIONS, QUEUE_LABELS } from "@/lib/moderation";
import { useAsync } from "@/lib/use-async";

import { QueueItem } from "./queue-item";

const QUEUES: ModerationQueueType[] = ["REPORTS", "NEW_SELLERS", "AUTO_FLAGGED"];

/** The three queues with their counts, and a listing lookup (F-25). */
export function ModerationConsole() {
  const [queue, setQueue] = useState<ModerationQueueType>("REPORTS");
  const [version, setVersion] = useState(0);
  const counts = useAsync(
    () => Promise.all(QUEUES.map((type) => adminApi.moderationQueue(type, 0))),
    [version],
  );
  const refresh = () => setVersion((current) => current + 1);

  return (
    <div className="space-y-6">
      <ListingLookup />
      <Tabs value={queue} onValueChange={(value) => setQueue(value as ModerationQueueType)}>
        <TabsList className="w-full flex-wrap sm:w-auto">
          {QUEUES.map((type, index) => {
            const total = counts.data?.[index]?.totalElements;
            return (
              <TabsTrigger key={type} value={type}>
                {QUEUE_LABELS[type]}
                {total !== undefined && <span className="ml-1 tabular-nums">({total})</span>}
              </TabsTrigger>
            );
          })}
        </TabsList>
        {QUEUES.map((type) => (
          <TabsContent key={type} value={type} className="mt-4">
            <QueueList type={type} version={version} onChanged={refresh} />
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}

function QueueList({
  type,
  version,
  onChanged,
}: {
  type: ModerationQueueType;
  version: number;
  onChanged: () => void;
}) {
  const [page, setPage] = useState(0);
  // The time the clocks are read against: when this page of the queue arrived.
  const { data, error, loading } = useAsync(
    () => adminApi.moderationQueue(type, page).then((result) => ({ result, at: Date.now() })),
    [type, page, version],
  );

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{QUEUE_DESCRIPTIONS[type]}</p>
      {error && !data ? (
        <Alert variant="destructive">
          <AlertTitle>Could not load this queue</AlertTitle>
          <AlertDescription>{error.userMessage}</AlertDescription>
        </Alert>
      ) : loading && !data ? (
        <Skeleton className="h-40 w-full" />
      ) : data && data.result.content.length === 0 ? (
        <p className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
          Nothing waiting here.
        </p>
      ) : (
        <ul className="space-y-3">
          {data?.result.content.map((item) => (
            <QueueItem key={item.listing.id} item={item} now={data.at} onChanged={onChanged} />
          ))}
        </ul>
      )}
      {data && data.result.totalPages > 1 && (
        <div className="flex items-center justify-between text-sm">
          <Button
            variant="outline"
            size="sm"
            disabled={page === 0}
            onClick={() => setPage(page - 1)}
          >
            Previous
          </Button>
          <span>
            Page {page + 1} of {data.result.totalPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={!data.result.hasNext}
            onClick={() => setPage(page + 1)}
          >
            Next
          </Button>
        </div>
      )}
    </div>
  );
}

/** Go straight to one listing's actions and audit log by its id or reference. */
function ListingLookup() {
  const router = useRouter();
  const [value, setValue] = useState("");
  const target = value.trim();
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (target) router.push(`/admin/listings/${encodeURIComponent(target)}`);
      }}
    >
      <div className="min-w-60 flex-1 space-y-1">
        <Label htmlFor="admin-lookup">Find a listing by id or reference</Label>
        <Input id="admin-lookup" value={value} onChange={(event) => setValue(event.target.value)} />
      </div>
      <Button type="submit" variant="outline" disabled={!target}>
        Open
      </Button>
    </form>
  );
}
