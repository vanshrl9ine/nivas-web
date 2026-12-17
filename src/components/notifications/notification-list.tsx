"use client";

import Link from "next/link";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toastApiError } from "@/lib/api/toast-error";
import { notificationApi } from "@/lib/api/endpoints";
import type { NotificationItem } from "@/lib/api/types";
import { formatRelative } from "@/lib/format";
import { safeInternalHref } from "@/lib/links";
import { cn } from "@/lib/utils";
import { track } from "@/lib/analytics";
import { alertPromotionItem } from "@/lib/placements/alert";
import { PromotedSlot } from "@/components/promoted/promoted-slot";

/**
 * Inbox rows, shared by the header popover and the full page.
 *
 * The API orders unread first, then newest, so the list needs no sorting here.
 */
export function NotificationList({
  items,
  loading,
  onChanged,
  onNavigate,
  showSponsored = false,
  empty,
}: {
  items: NotificationItem[] | null;
  loading: boolean;
  /** After anything is marked read, so the caller re-reads the list and the count. */
  onChanged: () => void;
  /** E.g. to close the popover when a row's link is followed. */
  onNavigate?: () => void;
  /**
   * Show an alert's sponsored home (F-07). Only the `/notifications` page
   * does: it is the one private page allowed a promotion (T-01), so the
   * header popover, which opens on every page, never shows one.
   */
  showSponsored?: boolean;
  /** What to show with nothing to list; the bell's short line by default. */
  empty?: React.ReactNode;
}) {
  async function markRead(item: NotificationItem) {
    if (item.readAt) return;
    try {
      await notificationApi.markRead(item.id);
      onChanged();
      announceNotificationsChanged();
    } catch (caught) {
      toastApiError(caught, "Could not mark that read");
    }
  }

  if (loading && !items) {
    return (
      <div className="space-y-2">
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-14 w-full" />
      </div>
    );
  }

  if (!items || items.length === 0) {
    return empty ?? <p className="py-6 text-center text-sm text-muted-foreground">Nothing yet.</p>;
  }

  return (
    <ul className="divide-y">
      {items.map((item) => {
        // The link is stored data from another service; only same-site paths
        // are followed, so a message cannot send anyone off-site.
        const href = safeInternalHref(item.link);
        const unread = !item.readAt;
        const content = (
          <>
            <div className="flex items-start gap-2">
              <span
                className={cn(
                  "mt-1.5 size-2 shrink-0 rounded-full",
                  unread ? "bg-primary" : "bg-transparent",
                )}
                aria-hidden
              />
              <div className="min-w-0 flex-1">
                <div className={cn("text-sm", unread && "font-medium")}>{item.title}</div>
                <p className="line-clamp-3 text-sm text-muted-foreground">{item.body}</p>
                <div className="mt-1 text-xs text-muted-foreground">
                  {formatRelative(item.createdAt)}
                </div>
              </div>
            </div>
          </>
        );

        const sponsored = showSponsored ? alertPromotionItem(item.promotion) : null;

        return (
          <li key={item.id} className="py-2">
            {href ? (
              <Link
                href={href}
                className="block rounded-md p-1 hover:bg-accent"
                onClick={() => {
                  void markRead(item);
                  track("notification_opened", { notification_type: item.template });
                  onNavigate?.();
                }}
              >
                {content}
              </Link>
            ) : (
              <div className="flex items-start gap-2 p-1">
                <div className="min-w-0 flex-1">{content}</div>
                {unread && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="shrink-0"
                    onClick={() => void markRead(item)}
                  >
                    Mark read
                  </Button>
                )}
              </div>
            )}
            {sponsored && (
              <div className="mt-2 pl-5">
                <PromotedSlot
                  item={sponsored}
                  position={1}
                  listName="alert_inapp"
                  variant="alert"
                />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Tells every NotificationBell that read state changed somewhere else (the
 * /notifications page), so the badge does not wait for its next poll.
 */
export const NOTIFICATIONS_CHANGED = "nivas:notifications-changed";

export function announceNotificationsChanged() {
  window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));
}

/** Shared by the popover and the page header. */
export async function markAllNotificationsRead(onChanged: () => void) {
  try {
    const { updated } = await notificationApi.markAllRead();
    if (updated > 0) toast.success(`Marked ${updated} as read`);
    onChanged();
    announceNotificationsChanged();
  } catch (caught) {
    toastApiError(caught, "Could not mark them read");
  }
}
