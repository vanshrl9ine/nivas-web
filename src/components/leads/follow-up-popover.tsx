"use client";

import { useState } from "react";
import { BellRing } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toastApiError } from "@/lib/api/toast-error";
import { leadApi } from "@/lib/api/endpoints";
import type { LeadResponse } from "@/lib/api/types";
import { formatDateTime, fromDateTimeLocal, toDateTimeLocal } from "@/lib/format";

/** Tomorrow at 10am local: the commonest "call them back" time. */
function defaultFollowUp(): string {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  date.setHours(10, 0, 0, 0);
  return toDateTimeLocal(date.toISOString());
}

/** Sets or clears a lead's follow-up reminder. */
export function FollowUpPopover({
  lead,
  onChanged,
}: {
  lead: LeadResponse;
  onChanged: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);

  function openChange(next: boolean) {
    // Seeded on open rather than in an effect, so reopening shows the current value.
    if (next) setValue(toDateTimeLocal(lead.followUpAt) || defaultFollowUp());
    setOpen(next);
  }

  async function save(at: string | null) {
    setSaving(true);
    try {
      await leadApi.setFollowUp(lead.id, at);
      toast.success(at ? `Follow-up set for ${formatDateTime(at)}` : "Follow-up cleared");
      setOpen(false);
      onChanged();
    } catch (caught) {
      // A date more than a year out is refused; the message says so.
      toastApiError(caught, "Could not set that follow-up");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Popover open={open} onOpenChange={openChange}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm">
          <BellRing className="size-4" />
          {lead.followUpAt ? formatDateTime(lead.followUpAt) : "Follow up"}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 space-y-3">
        <div className="space-y-2">
          <Label htmlFor={`follow-up-${lead.id}`}>Remind me</Label>
          <Input
            id={`follow-up-${lead.id}`}
            type="datetime-local"
            // The lead service refuses a reminder more than a few minutes in
            // the past; the picker says so up front.
            min={toDateTimeLocal(new Date().toISOString())}
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            A reminder lands in your notifications when it is due.
          </p>
        </div>
        <div className="flex justify-between gap-2">
          {lead.followUpAt ? (
            <Button variant="ghost" size="sm" disabled={saving} onClick={() => void save(null)}>
              Clear
            </Button>
          ) : (
            <span />
          )}
          <Button
            size="sm"
            disabled={saving || !fromDateTimeLocal(value)}
            onClick={() => void save(fromDateTimeLocal(value))}
          >
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
