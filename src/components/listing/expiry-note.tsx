import { Clock } from "lucide-react";

import type { PropertyStatus } from "@/lib/api/types";
import { describeExpiry, type ExpiryTone } from "@/lib/listing-lifecycle";
import { cn } from "@/lib/utils";

const TONES: Record<ExpiryTone, string> = {
  ok: "text-muted-foreground",
  soon: "text-amber-700 dark:text-amber-300",
  expired: "text-orange-700 dark:text-orange-300",
};

/** When a live listing drops out of search. Renders nothing where expiry does not apply. */
export function ExpiryNote({
  status,
  expiresAt,
  className,
}: {
  status: PropertyStatus;
  expiresAt: string | null | undefined;
  className?: string;
}) {
  const expiry = describeExpiry(status, expiresAt);
  if (!expiry) return null;
  return (
    <span className={cn("flex items-center gap-1", TONES[expiry.tone], className)}>
      <Clock className="size-3" />
      {expiry.label}
    </span>
  );
}
