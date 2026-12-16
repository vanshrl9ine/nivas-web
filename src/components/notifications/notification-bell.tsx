"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Bell } from "lucide-react";

import {
  markAllNotificationsRead,
  NOTIFICATIONS_CHANGED,
  NotificationList,
} from "@/components/notifications/notification-list";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { notificationApi } from "@/lib/api/endpoints";
import { useAsync } from "@/lib/use-async";

/** Often enough that a new enquiry shows within a minute, rare enough to be free. */
const POLL_MS = 60_000;
const PREVIEW_SIZE = 8;

/**
 * Header bell with the unread count.
 *
 * Polled rather than pushed: the backend has no push channel to the browser,
 * and a count that is up to a minute stale is fine for a badge. It also
 * re-checks when the tab regains focus, which is when someone is looking.
 * Render only for a signed-in user — every call here needs a token.
 */
export function NotificationBell() {
  const [tick, setTick] = useState(0);
  const [open, setOpen] = useState(false);
  const bump = useCallback(() => setTick((current) => current + 1), []);

  useEffect(() => {
    const interval = window.setInterval(bump, POLL_MS);
    window.addEventListener("focus", bump);
    window.addEventListener(NOTIFICATIONS_CHANGED, bump);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", bump);
      window.removeEventListener(NOTIFICATIONS_CHANGED, bump);
    };
  }, [bump]);

  const { data: unread } = useAsync(() => notificationApi.unreadCount(), [tick]);
  const count = unread?.count ?? 0;

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) bump();
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={count > 0 ? `Notifications, ${count} unread` : "Notifications"}
        >
          <Bell className="size-4" />
          {count > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-medium text-white">
              {count > 99 ? "99+" : count}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-3">
        {/* Mounted only while open, so the list is fetched on demand. */}
        {open && (
          <BellContents
            tick={tick}
            unread={count}
            onChanged={bump}
            onNavigate={() => setOpen(false)}
          />
        )}
      </PopoverContent>
    </Popover>
  );
}

function BellContents({
  tick,
  unread,
  onChanged,
  onNavigate,
}: {
  tick: number;
  unread: number;
  onChanged: () => void;
  onNavigate: () => void;
}) {
  const { data, loading } = useAsync(() => notificationApi.list(0, PREVIEW_SIZE), [tick]);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">Notifications</span>
        {unread > 0 && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void markAllNotificationsRead(onChanged)}
          >
            Mark all read
          </Button>
        )}
      </div>
      <div className="max-h-96 overflow-y-auto">
        <NotificationList
          items={data?.content ?? null}
          loading={loading}
          onChanged={onChanged}
          onNavigate={onNavigate}
        />
      </div>
      <Button asChild variant="outline" size="sm" className="w-full">
        <Link href="/notifications" onClick={onNavigate}>
          See all
        </Link>
      </Button>
    </div>
  );
}
