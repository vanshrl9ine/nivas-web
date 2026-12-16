import { Badge } from "@/components/ui/badge";
import type { LeadStatus, OrderStatus, PropertyStatus } from "@/lib/api/types";
import { humanise } from "@/lib/format";

/** Colour carries meaning here: green is live, amber is waiting on someone. */
const PROPERTY_VARIANTS: Record<PropertyStatus, string> = {
  DRAFT: "bg-muted text-neutral-700 dark:text-neutral-300",
  PENDING_REVIEW: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  ACTIVE: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
  SOLD: "bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200",
  RENTED: "bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200",
  ARCHIVED: "bg-muted text-neutral-700 dark:text-neutral-300 line-through",
  // Not closed — one click brings it back — so it reads as "needs you", not "done".
  EXPIRED: "bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-200",
};

const LEAD_VARIANTS: Record<LeadStatus, string> = {
  NEW: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
  CONTACTED: "bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200",
  QUALIFIED: "bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-200",
  CLOSED: "bg-muted text-neutral-700 dark:text-neutral-300",
  SPAM: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200",
};

const ORDER_VARIANTS: Record<OrderStatus, string> = {
  CREATED: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  PENDING: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  PAID: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
  FAILED: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200",
  EXPIRED: "bg-muted text-neutral-700 dark:text-neutral-300",
  CANCELLED: "bg-muted text-neutral-700 dark:text-neutral-300",
  REFUND_DUE: "bg-orange-100 text-orange-900 dark:bg-orange-950 dark:text-orange-200",
  REFUNDED: "bg-muted text-neutral-700 dark:text-neutral-300",
};

/** CREATED and PENDING read as "awaiting payment": that is what they mean to a buyer. */
const ORDER_LABELS: Record<OrderStatus, string> = {
  CREATED: "Awaiting payment",
  PENDING: "Awaiting payment",
  PAID: "Paid",
  FAILED: "Failed",
  EXPIRED: "Expired",
  CANCELLED: "Cancelled",
  REFUND_DUE: "Refund due",
  REFUNDED: "Refunded",
};

/**
 * The words the dashboard tabs use too, so a badge never says "Active" under
 * a "Live" tab. "In review" promised a reviewer; while review is the owner's
 * own step, the listing is awaiting their publish.
 */
export const PROPERTY_STATUS_LABELS: Record<PropertyStatus, string> = {
  DRAFT: "Draft",
  PENDING_REVIEW: "Awaiting publish",
  ACTIVE: "Live",
  EXPIRED: "Expired",
  SOLD: "Sold",
  RENTED: "Rented",
  ARCHIVED: "Archived",
};

export function StatusBadge({ status }: { status: PropertyStatus }) {
  return (
    <Badge variant="secondary" className={PROPERTY_VARIANTS[status]}>
      {PROPERTY_STATUS_LABELS[status]}
    </Badge>
  );
}

export function LeadStatusBadge({ status }: { status: LeadStatus }) {
  return (
    <Badge variant="secondary" className={LEAD_VARIANTS[status]}>
      {humanise(status)}
    </Badge>
  );
}

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return (
    <Badge variant="secondary" className={ORDER_VARIANTS[status]}>
      {ORDER_LABELS[status]}
    </Badge>
  );
}
