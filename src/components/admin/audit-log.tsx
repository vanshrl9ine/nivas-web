"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { adminApi } from "@/lib/api/endpoints";
import { formatDateTime } from "@/lib/format";
import { TAKEDOWN_REASON_LABELS, auditActionLabel } from "@/lib/moderation";
import type { TakedownReason } from "@/lib/api/types";
import { useAsync } from "@/lib/use-async";

/** Who did what to a listing, newest first (`GET /admin/moderation/audit`). */
export function AuditLog({ listingId, version = 0 }: { listingId: string; version?: number }) {
  const { data, error, loading } = useAsync(() => adminApi.audit(listingId), [listingId, version]);

  if (loading && !data) return <Skeleton className="h-24 w-full" />;
  if (error && !data) {
    return (
      <p className="text-sm text-destructive">Could not load the audit log: {error.userMessage}</p>
    );
  }
  const entries = [...(data ?? [])].sort((a, b) => b.at.localeCompare(a.at));
  if (entries.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">No moderation actions on this listing yet.</p>
    );
  }
  return (
    <ol className="space-y-2 text-sm">
      {entries.map((entry, index) => (
        <li key={`${entry.at}-${index}`} className="rounded-md border p-2">
          <div className="flex flex-wrap justify-between gap-2">
            <span className="font-medium">{auditActionLabel(entry.action)}</span>
            <span className="text-xs text-muted-foreground">{formatDateTime(entry.at)}</span>
          </div>
          {entry.reasonCode && (
            <p className="text-xs">
              Reason:{" "}
              {TAKEDOWN_REASON_LABELS[entry.reasonCode as TakedownReason] ?? entry.reasonCode}
            </p>
          )}
          {entry.note && <p className="text-xs text-muted-foreground">“{entry.note}”</p>}
          <p className="text-xs text-muted-foreground">By admin {entry.adminId.slice(0, 8)}</p>
        </li>
      ))}
    </ol>
  );
}
