"use client";

import Link from "next/link";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api/client";
import { notificationApi } from "@/lib/api/endpoints";
import type { NotificationItem } from "@/lib/api/types";
import { formatRelative } from "@/lib/format";
import { safeInternalHref } from "@/lib/links";
import { cn } from "@/lib/utils";
import { track } from "@/lib/analytics";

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
}: {
  items: NotificationItem[] | null;
  loading: boolean;
  /** After anything is marked read, so the caller re-reads the list and the count. */
  onChanged: () => void;
  /** E.g. to close the popover when a row's link is followed. */
  onNavigate?: () => void;
}) {
  async function markRead(item: NotificationItem) {
    if (item.readAt) return;
    try {
      await notificationApi.markRead(item.id);
      onChanged();
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.userMessage : "Could not mark that read");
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
    return <p className="py-6 text-center text-sm text-muted-foreground">Nothing yet.</p>;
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
          </li>
        );
      })}
    </ul>
  );
}

/** Shared by the popover and the page header. */
export async function markAllNotificationsRead(onChanged: () => void) {
  try {
    const { updated } = await notificationApi.markAllRead();
    if (updated > 0) toast.success(`Marked ${updated} as read`);
    onChanged();
  } catch (caught) {
    toast.error(caught instanceof ApiError ? caught.userMessage : "Could not mark them read");
  }
}
