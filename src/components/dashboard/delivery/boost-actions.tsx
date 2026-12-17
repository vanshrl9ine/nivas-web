"use client";

import { useState } from "react";
import { toast } from "sonner";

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
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api/client";
import { placementApi, propertyApi } from "@/lib/api/endpoints";
import type { PlacementDelivery } from "@/lib/api/types";
import { track } from "@/lib/analytics";
import { boostSummary, endErrorMessage, moveErrorMessage, moveTargets } from "@/lib/boosts";
import { formatDate, formatRupees } from "@/lib/format";
import { useAsync } from "@/lib/use-async";

export type BoostAction = "move" | "end";

/** Move a live boost to another live listing, or end it early for a credit. */
export function BoostActionDialog({
  action,
  placement,
  citySlug,
  onClose,
  onDone,
}: {
  action: BoostAction | null;
  placement: PlacementDelivery;
  /** The boosted listing's city, to list same-city listings first. */
  citySlug?: string | null;
  onClose: () => void;
  onDone: () => void;
}) {
  return (
    <Dialog open={action !== null} onOpenChange={(open) => !open && onClose()}>
      {action === "move" && (
        <MoveForm placement={placement} citySlug={citySlug} onClose={onClose} onDone={onDone} />
      )}
      {action === "end" && <EndForm placement={placement} onClose={onClose} onDone={onDone} />}
    </Dialog>
  );
}

function MoveForm({
  placement,
  citySlug,
  onClose,
  onDone,
}: {
  placement: PlacementDelivery;
  citySlug?: string | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const live = useAsync(() => propertyApi.listMine("ACTIVE", 0, 100), []);
  const targets = moveTargets(live.data?.content ?? [], placement.listingId, citySlug);
  const [target, setTarget] = useState("");
  const [saving, setSaving] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);

  async function move() {
    setSaving(true);
    setRefusal(null);
    try {
      await placementApi.move(placement.placementId, target);
      track("boost_moved", { surface: placement.surface });
      toast.success("Boost moved. It shows on the new listing within a minute.");
      onClose();
      onDone();
    } catch (caught) {
      if (caught instanceof ApiError && caught.isSessionExpired) return;
      setRefusal(
        caught instanceof ApiError
          ? moveErrorMessage(caught.code, caught.userMessage)
          : "Could not move the boost",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Move this boost</DialogTitle>
        <DialogDescription>
          {boostSummary(placement)}. It keeps its end date and moves to another of your live
          listings in the same area.
        </DialogDescription>
      </DialogHeader>
      {live.loading && !live.data ? (
        <Skeleton className="h-9 w-full" />
      ) : targets.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          You have no other live listing to move it to.
        </p>
      ) : (
        <div className="space-y-2">
          <Label htmlFor="move-target">Move to</Label>
          <Select value={target} onValueChange={setTarget}>
            <SelectTrigger id="move-target" className="w-full">
              <SelectValue placeholder="Pick a live listing" />
            </SelectTrigger>
            <SelectContent>
              {targets.map((listing) => (
                <SelectItem key={listing.id} value={listing.id}>
                  {listing.title} · {listing.city}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      {refusal && (
        <p role="alert" className="text-sm text-destructive">
          {refusal}
        </p>
      )}
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button disabled={!target || saving} onClick={() => void move()}>
          {saving ? "Moving…" : "Move boost"}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

function EndForm({
  placement,
  onClose,
  onDone,
}: {
  placement: PlacementDelivery;
  onClose: () => void;
  onDone: () => void;
}) {
  const [saving, setSaving] = useState(false);

  async function end() {
    setSaving(true);
    try {
      const ended = await placementApi.end(placement.placementId);
      const credit = ended.creditNote;
      toast.success(
        credit
          ? `Boost ended. Credit note ${credit.number} for ${formatRupees(credit.amount)} is on the order.`
          : "Boost ended.",
      );
      onClose();
      onDone();
    } catch (caught) {
      if (!(caught instanceof ApiError && caught.isSessionExpired)) {
        toast.error(
          caught instanceof ApiError
            ? endErrorMessage(caught.code, caught.userMessage)
            : "Could not end the boost",
        );
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>End this boost early?</DialogTitle>
        <DialogDescription>
          {placement.surfaceName} in {placement.scopeName} stops today instead of{" "}
          {formatDate(placement.endsOn)}. The unused days come back as a credit note on the order.
        </DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Keep it running
        </Button>
        <Button variant="destructive" disabled={saving} onClick={() => void end()}>
          {saving ? "Ending…" : "End boost"}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

/** Move / End buttons for one live boost, with their dialogs. */
export function BoostActions({
  placement,
  citySlug,
  onDone,
}: {
  placement: PlacementDelivery;
  citySlug?: string | null;
  onDone: () => void;
}) {
  const [action, setAction] = useState<BoostAction | null>(null);
  if (placement.status !== "LIVE") return null;
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        size="sm"
        variant="outline"
        aria-label={`Move ${placement.surfaceName} boost`}
        onClick={() => setAction("move")}
      >
        Move
      </Button>
      <Button
        size="sm"
        variant="outline"
        aria-label={`End ${placement.surfaceName} boost early`}
        onClick={() => setAction("end")}
      >
        End early
      </Button>
      <BoostActionDialog
        action={action}
        placement={placement}
        citySlug={citySlug}
        onClose={() => setAction(null)}
        onDone={onDone}
      />
    </div>
  );
}
