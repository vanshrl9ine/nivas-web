"use client";

import { ModerationConsole } from "@/components/admin/moderation-console";
import { RequireAdmin } from "@/components/admin/require-admin";

export default function AdminPage() {
  return (
    <RequireAdmin>
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
        <div>
          <h1 className="text-2xl font-semibold">Moderation</h1>
          <p className="text-sm text-muted-foreground">
            Reports, new sellers&apos; first listings and auto-flagged listings. Every action is
            written to the listing&apos;s audit log.
          </p>
        </div>
        <ModerationConsole />
      </div>
    </RequireAdmin>
  );
}
