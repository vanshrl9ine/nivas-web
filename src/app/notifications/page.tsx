"use client";

import { useState } from "react";

import {
  markAllNotificationsRead,
  NotificationList,
} from "@/components/notifications/notification-list";
import { EmptyState } from "@/components/empty-state";
import { RequireAuth } from "@/components/require-auth";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { notificationApi } from "@/lib/api/endpoints";
import { useAsync } from "@/lib/use-async";

export default function NotificationsPage() {
  return (
    <RequireAuth>
      <NotificationsView />
    </RequireAuth>
  );
}

function NotificationsView() {
  const [page, setPage] = useState(0);
  const { data, error, loading, reload } = useAsync(() => notificationApi.list(page), [page]);
  const anyUnread = data?.content.some((item) => !item.readAt) ?? false;

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Notifications</h1>
          <p className="text-sm text-muted-foreground">
            New enquiries, follow-up reminders, saved-search matches and payment updates.
          </p>
        </div>
        {anyUnread && (
          <Button variant="outline" size="sm" onClick={() => void markAllNotificationsRead(reload)}>
            Mark all read
          </Button>
        )}
      </div>

      {error && (
        <Alert variant="destructive" className="mb-4">
          <AlertTitle>Could not load notifications</AlertTitle>
          <AlertDescription>{error.userMessage}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardContent className="p-4">
          <NotificationList
            items={data?.content ?? null}
            loading={loading}
            onChanged={reload}
            showSponsored
            empty={
              <EmptyState
                title="No notifications yet"
                className="border-0 py-10"
                action={{
                  href: "/search",
                  label: "Search and save a search",
                  name: "notifications_search",
                }}
              >
                We&apos;ll tell you here when a seller replies, a saved search finds a new home, or
                a home you shortlisted drops its price.
              </EmptyState>
            }
          />
        </CardContent>
      </Card>

      {data && data.totalPages > 1 && (
        <div className="mt-6 flex items-center justify-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page === 0}
            onClick={() => setPage((current) => current - 1)}
          >
            Previous
          </Button>
          <span className="px-3 text-sm text-muted-foreground">
            Page {data.page + 1} of {data.totalPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={!data.hasNext}
            onClick={() => setPage((current) => current + 1)}
          >
            Next
          </Button>
        </div>
      )}
    </div>
  );
}
