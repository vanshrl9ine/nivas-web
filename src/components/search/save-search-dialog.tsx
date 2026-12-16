"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toastApiError } from "@/lib/api/toast-error";
import { savedSearchApi } from "@/lib/api/endpoints";
import type { AlertFrequency, SearchCriteria } from "@/lib/api/types";
import { track } from "@/lib/analytics";
import { formatPrice } from "@/lib/format";
import { countActiveFilters, describeSearch } from "@/lib/search-params";

/** The backend's limit on a saved search's name. */
const NAME_MAX = 120;

const FREQUENCY_LABELS: Record<AlertFrequency, string> = {
  NONE: "Don't alert me",
  INSTANT: "As soon as something matches",
  DAILY: "A daily digest",
  WEEKLY: "A weekly digest",
};

export function SaveSearchDialog({
  criteria,
  children,
  onSaved,
}: {
  criteria: SearchCriteria;
  children: React.ReactNode;
  onSaved?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [frequency, setFrequency] = useState<AlertFrequency>("DAILY");
  const [saving, setSaving] = useState(false);
  // Synchronous guard: Enter pressed twice fires two keydowns before the
  // disabled button re-renders, and the second POST is refused as a duplicate.
  const savingRef = useRef(false);

  function openChange(next: boolean) {
    // Prefilled with what the search is, so naming it is optional work.
    if (next) setName(describeSearch(criteria, formatPrice).slice(0, NAME_MAX));
    setOpen(next);
  }

  async function save() {
    if (savingRef.current) return;
    if (!name.trim()) {
      toast.error("Give this search a name.");
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      // Paging is stripped before saving: "page 3 of my search" is not a search,
      // and storing it would make an alert start from an arbitrary offset.
      const filters: SearchCriteria = { ...criteria };
      delete filters.page;
      delete filters.size;

      await savedSearchApi.create({
        name: name.trim(),
        criteria: filters,
        alertFrequency: frequency,
      });

      toast.success(`Saved "${name.trim()}"`);
      track("saved_search_created", {
        has_search_term: Boolean(filters.q?.trim()),
        filter_count: countActiveFilters(filters),
      });
      setOpen(false);
      setName("");
      onSaved?.();
    } catch (error) {
      toastApiError(error, "Could not save that search");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={openChange}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Save this search</DialogTitle>
          <DialogDescription>
            Your filters are stored exactly as they are now. Alerts only ever include listings
            published since the last time you were told.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="saved-search-name">Name</Label>
            <Input
              id="saved-search-name"
              placeholder="2 BHK under 40k in Koramangala"
              value={name}
              maxLength={NAME_MAX}
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  void save();
                }
              }}
              autoFocus
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="saved-search-frequency">Alert me</Label>
            <Select
              value={frequency}
              onValueChange={(value) => setFrequency(value as AlertFrequency)}
            >
              <SelectTrigger id="saved-search-frequency" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(FREQUENCY_LABELS) as AlertFrequency[]).map((option) => (
                  <SelectItem key={option} value={option}>
                    {FREQUENCY_LABELS[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={saving}>
            {saving ? "Saving…" : "Save search"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
