"use client";

import { useState } from "react";
import { Zap } from "lucide-react";

import { BoostActions } from "@/components/dashboard/delivery/boost-actions";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { placementApi } from "@/lib/api/endpoints";
import type { ListingType, PropertyStatus } from "@/lib/api/types";
import { boostSummary } from "@/lib/boosts";
import { CLOSE_REASONS, closeTargets } from "@/lib/listing-lifecycle";
import { useAsync } from "@/lib/use-async";

const TARGET_LABELS: Record<string, string> = {
  SOLD: "Mark as sold",
  RENTED: "Mark as rented",
  ARCHIVED: "Archive (take it down)",
};

export interface ClosableListing {
  id: string;
  title: string;
  status: PropertyStatus;
  listingType: ListingType;
  /** Lists same-city listings first when moving a live boost. */
  citySlug?: string | null;
}

/**
 * Takes a listing out of circulation with a reason.
 *
 * The reason is what lets the seller's history and analytics tell a sale made
 * here from one made elsewhere, or from a withdrawal — so the dialog asks for
 * it rather than offering bare "sold" / "archive" buttons.
 */
export function CloseListingDialog({
  listing,
  onOpenChange,
  onConfirm,
}: {
  /** Null keeps the dialog closed. */
  listing: ClosableListing | null;
  onOpenChange: (open: boolean) => void;
  onConfirm: (target: PropertyStatus, reason: string) => Promise<boolean>;
}) {
  return (
    <Dialog open={listing !== null} onOpenChange={onOpenChange}>
      {/* Keyed so each opening starts from that listing's own defaults. */}
      {listing && (
        <CloseForm
          key={listing.id}
          listing={listing}
          onCancel={() => onOpenChange(false)}
          onConfirm={onConfirm}
        />
      )}
    </Dialog>
  );
}

function CloseForm({
  listing,
  onCancel,
  onConfirm,
}: {
  listing: ClosableListing;
  onCancel: () => void;
  onConfirm: (target: PropertyStatus, reason: string) => Promise<boolean>;
}) {
  const targets = closeTargets(listing.status, listing.listingType);
  const [target, setTarget] = useState<PropertyStatus | undefined>(targets[0]);
  const reasons =
    target && target in CLOSE_REASONS ? CLOSE_REASONS[target as keyof typeof CLOSE_REASONS] : [];
  const [reason, setReason] = useState<string>(reasons[0]?.value ?? "");
  const [saving, setSaving] = useState(false);
  // A live boost would keep being paid for on a closed listing: offer to move
  // or end it first. Silent if the boosts can't be loaded; closing still works.
  const boosts = useAsync(() => placementApi.mine(listing.id), [listing.id]);
  const liveBoosts = (boosts.data ?? []).filter((placement) => placement.status === "LIVE");

  function pickTarget(next: PropertyStatus) {
    setTarget(next);
    const options = CLOSE_REASONS[next as keyof typeof CLOSE_REASONS] ?? [];
    setReason(options[0]?.value ?? "");
  }

  async function confirm() {
    if (!target) return;
    setSaving(true);
    const ok = await onConfirm(target, reason);
    setSaving(false);
    if (ok) onCancel();
  }

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Close this listing</DialogTitle>
        <DialogDescription className="line-clamp-2">{listing.title}</DialogDescription>
      </DialogHeader>

      {targets.length > 0 && liveBoosts.length > 0 && (
        <Alert>
          <Zap className="size-4" />
          <AlertTitle>
            This listing has {liveBoosts.length === 1 ? "a live boost" : "live boosts"}
          </AlertTitle>
          <AlertDescription className="space-y-3">
            <p>
              Once it is closed the listing stops showing, so the boost delivers nothing. Move it to
              another live listing in the same area, or end it for a credit on the unused days.
            </p>
            {liveBoosts.map((placement) => (
              <div key={placement.placementId} className="space-y-2" data-live-boost>
                <p className="font-medium text-foreground">{boostSummary(placement)}</p>
                <BoostActions
                  placement={placement}
                  citySlug={listing.citySlug}
                  onDone={boosts.reload}
                />
              </div>
            ))}
          </AlertDescription>
        </Alert>
      )}

      {targets.length === 0 ? (
        <p className="text-sm text-muted-foreground">This listing is already closed.</p>
      ) : (
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="close-target">What happened</Label>
            <Select value={target} onValueChange={(value) => pickTarget(value as PropertyStatus)}>
              <SelectTrigger id="close-target" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {targets.map((option) => (
                  <SelectItem key={option} value={option}>
                    {TARGET_LABELS[option] ?? option}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="close-reason">Reason</Label>
            <Select value={reason} onValueChange={setReason}>
              <SelectTrigger id="close-reason" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {reasons.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <p className="text-xs text-muted-foreground">
            {target === "ARCHIVED"
              ? "Archiving is final: an archived listing cannot be reposted."
              : "A sold or rented listing can later be archived, but not put back on the market."}
          </p>
        </div>
      )}

      <DialogFooter>
        <Button variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          variant={target === "ARCHIVED" ? "destructive" : "default"}
          onClick={() => void confirm()}
          disabled={saving || !target}
        >
          {saving ? "Closing…" : "Close listing"}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
