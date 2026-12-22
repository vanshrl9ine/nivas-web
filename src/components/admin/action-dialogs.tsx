"use client";

import { useState } from "react";
import { toast } from "sonner";

import { PROPERTY_STATUS_LABELS } from "@/components/status-badge";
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
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/lib/api/client";
import { adminApi } from "@/lib/api/endpoints";
import {
  TAKEDOWN_REASONS,
  type ModerationSeller,
  type PropertyStatus,
  type SellerType,
  type TakedownReason,
} from "@/lib/api/types";
import {
  MAX_MODERATION_NOTE,
  MIN_TAKEDOWN_NOTE,
  TAKEDOWN_REASON_LABELS,
  publishCheckProblems,
} from "@/lib/moderation";

export type ListingAction = "takedown" | "restore" | "dismiss";
export type SellerAction = "relabel" | "deactivate";

interface Target {
  id: string;
  title: string;
}

function failed(caught: unknown, fallback: string) {
  if (caught instanceof ApiError && caught.isSessionExpired) return;
  toast.error(caught instanceof ApiError ? caught.userMessage : fallback);
}

/** Runs one action, says what happened, and tells the list to reload. */
function useRun(onDone: () => void, close: () => void) {
  const [busy, setBusy] = useState(false);
  // Failed publish checks stay in the dialog, where the moderator decides.
  const [problems, setProblems] = useState<string[] | null>(null);
  async function run<T>(
    action: () => Promise<T>,
    success: string | ((result: T) => string),
    fallback: string,
  ) {
    setBusy(true);
    setProblems(null);
    try {
      const result = await action();
      toast.success(typeof success === "string" ? success : success(result));
      close();
      onDone();
    } catch (caught) {
      const checks = publishCheckProblems(caught);
      if (checks) setProblems(checks);
      else failed(caught, fallback);
    } finally {
      setBusy(false);
    }
  }
  return { busy, run, problems };
}

/** A restore returns a listing to what it was, which need not be live (B1-W2-9). */
export function restoredMessage(status: PropertyStatus): string {
  return `Listing restored. Its status is now ${PROPERTY_STATUS_LABELS[status]}.`;
}

/** `409 publish_check_failed` on restore or dismiss: what stops the listing going live. */
export function PublishCheckProblems({ problems }: { problems: readonly string[] | null }) {
  if (!problems) return null;
  return (
    <Alert variant="destructive" data-publish-check-failed>
      <AlertTitle>The listing can&apos;t go live</AlertTitle>
      <AlertDescription>
        <ul className="list-disc pl-4">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
        <p className="mt-1">Nothing has changed: the listing stays off the site. Only its seller can change its details
          or plan.</p>
      </AlertDescription>
    </Alert>
  );
}

/** Take down, restore or dismiss reports, each behind a confirmation. */
export function ListingActionDialog({
  action,
  listing,
  onClose,
  onDone,
}: {
  action: ListingAction | null;
  listing: Target;
  onClose: () => void;
  onDone: () => void;
}) {
  return (
    <Dialog open={action !== null} onOpenChange={(open) => !open && onClose()}>
      {action === "takedown" && (
        <TakedownForm listing={listing} onClose={onClose} onDone={onDone} />
      )}
      {action === "restore" && <RestoreForm listing={listing} onClose={onClose} onDone={onDone} />}
      {action === "dismiss" && <DismissForm listing={listing} onClose={onClose} onDone={onDone} />}
    </Dialog>
  );
}

function TakedownForm({
  listing,
  onClose,
  onDone,
}: {
  listing: Target;
  onClose: () => void;
  onDone: () => void;
}) {
  const [reasonCode, setReasonCode] = useState<TakedownReason | "">("");
  const [note, setNote] = useState("");
  const { busy, run } = useRun(onDone, onClose);
  const ready = reasonCode !== "" && note.trim().length >= MIN_TAKEDOWN_NOTE;

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Take down “{listing.title}”?</DialogTitle>
        <DialogDescription>
          The listing closes at once and its page says it is gone. The seller is told the reason and
          your note, with the listing policy and how to appeal; signed-in reporters hear that action
          was taken.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="takedown-reason">Reason</Label>
          <Select
            value={reasonCode}
            onValueChange={(value) => setReasonCode(value as TakedownReason)}
          >
            <SelectTrigger id="takedown-reason" className="w-full">
              <SelectValue placeholder="Choose a reason" />
            </SelectTrigger>
            <SelectContent>
              {TAKEDOWN_REASONS.map((reason) => (
                <SelectItem key={reason} value={reason}>
                  {TAKEDOWN_REASON_LABELS[reason]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="takedown-note">Note to the seller</Label>
          <Textarea
            id="takedown-note"
            value={note}
            maxLength={MAX_MODERATION_NOTE}
            rows={4}
            aria-describedby="takedown-note-help"
            onChange={(event) => setNote(event.target.value)}
          />
          <p id="takedown-note-help" className="text-xs text-muted-foreground">
            The seller reads this. Say what was wrong, in at least {MIN_TAKEDOWN_NOTE} characters.
          </p>
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="destructive"
          disabled={!ready || busy}
          onClick={() =>
            reasonCode &&
            void run(
              () => adminApi.takedown(listing.id, { reasonCode, note: note.trim() }),
              "Listing taken down",
              "Could not take the listing down",
            )
          }
        >
          {busy ? "Taking down…" : "Take down"}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

function RestoreForm({
  listing,
  onClose,
  onDone,
}: {
  listing: Target;
  onClose: () => void;
  onDone: () => void;
}) {
  const { busy, run, problems } = useRun(onDone, onClose);
  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Restore “{listing.title}”?</DialogTitle>
        <DialogDescription>
          The listing goes back to what it was before the takedown or the reports. If that was live,
          it is at its old address and in search within a minute. One its seller has sold, rented
          out or withdrawn stays that way.
        </DialogDescription>
      </DialogHeader>
      <PublishCheckProblems problems={problems} />
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          disabled={busy}
          onClick={() =>
            void run(
              () => adminApi.restore(listing.id),
              ({ status }) => restoredMessage(status),
              "Could not restore the listing",
            )
          }
        >
          {busy ? "Restoring…" : "Restore"}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

function DismissForm({
  listing,
  onClose,
  onDone,
}: {
  listing: Target;
  onClose: () => void;
  onDone: () => void;
}) {
  const [note, setNote] = useState("");
  const { busy, run, problems } = useRun(onDone, onClose);
  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Dismiss the reports on “{listing.title}”?</DialogTitle>
        <DialogDescription>
          A live listing stays live. One these reports have hidden goes live again, unless its
          seller has closed or withdrawn it. Signed-in reporters hear that no action was taken.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-2">
        <Label htmlFor="dismiss-note">Why (kept in the audit log)</Label>
        <Textarea
          id="dismiss-note"
          value={note}
          maxLength={MAX_MODERATION_NOTE}
          rows={3}
          onChange={(event) => setNote(event.target.value)}
        />
      </div>
      <PublishCheckProblems problems={problems} />
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          disabled={busy || note.trim().length === 0}
          onClick={() =>
            void run(
              () => adminApi.dismissReports(listing.id, note.trim()),
              "Reports dismissed",
              "Could not dismiss the reports",
            )
          }
        >
          {busy ? "Dismissing…" : "Dismiss reports"}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

/** Relabel the seller as owner or agent, or deactivate their account. */
export function SellerActionDialog({
  action,
  seller,
  onClose,
  onDone,
}: {
  action: SellerAction | null;
  seller: ModerationSeller;
  onClose: () => void;
  onDone: () => void;
}) {
  return (
    <Dialog open={action !== null} onOpenChange={(open) => !open && onClose()}>
      {action === "relabel" && <RelabelForm seller={seller} onClose={onClose} onDone={onDone} />}
      {action === "deactivate" && (
        <DeactivateForm seller={seller} onClose={onClose} onDone={onDone} />
      )}
    </Dialog>
  );
}

function RelabelForm({
  seller,
  onClose,
  onDone,
}: {
  seller: ModerationSeller;
  onClose: () => void;
  onDone: () => void;
}) {
  const [sellerType, setSellerType] = useState<SellerType>(
    seller.sellerType === "AGENT" ? "OWNER" : "AGENT",
  );
  const [reason, setReason] = useState("");
  const { busy, run } = useRun(onDone, onClose);
  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Change {seller.displayName}’s seller type?</DialogTitle>
        <DialogDescription>
          Their listings show the new label (Owner or Agent) from now on. The change is audited.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="relabel-type">Seller type</Label>
          <Select value={sellerType} onValueChange={(value) => setSellerType(value as SellerType)}>
            <SelectTrigger id="relabel-type" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="OWNER">Owner</SelectItem>
              <SelectItem value="AGENT">Agent</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="relabel-reason">Reason</Label>
          <Textarea
            id="relabel-reason"
            value={reason}
            maxLength={MAX_MODERATION_NOTE}
            rows={3}
            onChange={(event) => setReason(event.target.value)}
          />
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          disabled={busy || reason.trim().length === 0 || sellerType === seller.sellerType}
          onClick={() =>
            void run(
              () => adminApi.setSellerType(seller.userId, { sellerType, reason: reason.trim() }),
              `Seller is now labelled ${sellerType === "AGENT" ? "Agent" : "Owner"}`,
              "Could not change the seller type",
            )
          }
        >
          {busy ? "Saving…" : "Change seller type"}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

function DeactivateForm({
  seller,
  onClose,
  onDone,
}: {
  seller: ModerationSeller;
  onClose: () => void;
  onDone: () => void;
}) {
  const { busy, run } = useRun(onDone, onClose);
  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Deactivate {seller.displayName}?</DialogTitle>
        <DialogDescription>
          They are signed out everywhere and cannot sign in again, and all their listings close.
          This cannot be undone from the console.
        </DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant="destructive"
          disabled={busy}
          onClick={() =>
            void run(
              () => adminApi.deactivateUser(seller.userId),
              "Seller deactivated",
              "Could not deactivate the seller",
            )
          }
        >
          {busy ? "Deactivating…" : "Deactivate seller"}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
