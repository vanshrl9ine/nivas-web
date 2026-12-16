"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/lib/api/client";
import { leadApi } from "@/lib/api/endpoints";
import { formatDateTime } from "@/lib/format";
import { useAsync } from "@/lib/use-async";

const MAX_NOTE_LENGTH = 2000;

/**
 * Private notes on one enquiry, newest first. Mounted only when expanded, so
 * an inbox of twenty leads does not fire twenty note requests.
 *
 * @param onAdded the first note counts as a reply, which changes the lead and
 *                the stats; the parent re-reads both
 */
export function LeadNotes({ leadId, onAdded }: { leadId: string; onAdded: () => void }) {
  const { data, error, loading, reload } = useAsync(() => leadApi.notes(leadId), [leadId]);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);

  async function add() {
    const body = draft.trim();
    if (!body) return;
    setSaving(true);
    try {
      await leadApi.addNote(leadId, body);
      setDraft("");
      reload();
      onAdded();
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.userMessage : "Could not save that note");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3 border-t pt-3">
      <div className="space-y-2">
        <Textarea
          rows={2}
          maxLength={MAX_NOTE_LENGTH}
          placeholder="Called back, viewing on Saturday…"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <div className="flex justify-end">
          <Button size="sm" disabled={saving || !draft.trim()} onClick={() => void add()}>
            {saving ? "Saving…" : "Add note"}
          </Button>
        </div>
      </div>

      {error ? (
        <p className="text-sm text-destructive">{error.userMessage}</p>
      ) : loading && !data ? (
        <Skeleton className="h-12 w-full" />
      ) : data && data.length > 0 ? (
        <ul className="space-y-2">
          {data.map((note) => (
            <li key={note.id} className="rounded-md bg-muted/50 p-2 text-sm">
              <p className="whitespace-pre-line">{note.body}</p>
              <p className="mt-1 text-xs text-muted-foreground">{formatDateTime(note.createdAt)}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">No notes yet. Only you can see them.</p>
      )}
    </div>
  );
}
