"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { CheckCircle2, Flag } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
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
import { Textarea } from "@/components/ui/textarea";
import { track } from "@/lib/analytics";
import { propertyApi } from "@/lib/api/endpoints";
import type { ReportReason } from "@/lib/api/types";
import {
  MAX_REPORT_DETAILS,
  REPORT_REASON_LABELS,
  REPORT_REASON_ORDER,
  REPORT_THANKS,
  reportErrorMessage,
  reporterId,
} from "@/lib/report";

export interface ReportListingButtonProps {
  listingId: string;
}

/**
 * "Report this listing" and its dialog (F-24, FE2-10). Works signed out.
 * The dialog traps focus, is `aria-modal`, and Escape closes it and returns
 * focus to the button (Radix Dialog).
 */
export function ReportListingButton({ listingId }: ReportListingButtonProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="h-11 justify-start text-muted-foreground"
        onClick={() => setOpen(true)}
      >
        <Flag aria-hidden />
        Report this listing
      </Button>
      <ReportListingDialog listingId={listingId} open={open} onOpenChange={setOpen} />
    </>
  );
}

/**
 * The dialog alone, for surfaces that open it from their own menu (the
 * mobile contact bar), so closing that menu does not unmount it.
 */
export function ReportListingDialog({
  listingId,
  open,
  onOpenChange,
}: {
  listingId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open && <ReportForm listingId={listingId} onClose={() => onOpenChange(false)} />}
    </Dialog>
  );
}

function ReportForm({ listingId, onClose }: { listingId: string; onClose: () => void }) {
  const id = useId();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!reason) {
      setError("Choose what's wrong with this listing.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const text = details.trim();
      const reporter = reporterId();
      await propertyApi.report(listingId, {
        reason,
        ...(text ? { details: text.slice(0, MAX_REPORT_DETAILS) } : {}),
        ...(reporter ? { reporterId: reporter } : {}),
      });
      // The reason code only: the details text never goes to analytics.
      track("report_listing", { listing_id: listingId, reason });
      setSent(true);
    } catch (caught) {
      setError(reportErrorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CheckCircle2 className="size-5 text-emerald-600" aria-hidden />
            Report sent
          </DialogTitle>
          <DialogDescription>{REPORT_THANKS}</DialogDescription>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          If you were asked to pay before a visit, stop and read our{" "}
          <Link href="/safety" className="underline underline-offset-4">
            safety tips
          </Link>
          . To raise a formal complaint, see{" "}
          <Link href="/grievance" className="underline underline-offset-4">
            grievance redressal
          </Link>
          .
        </p>
        <DialogFooter>
          <Button type="button" onClick={onClose}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    );
  }

  return (
    <DialogContent>
      <form onSubmit={submit} className="space-y-4">
        <DialogHeader>
          <DialogTitle>Report this listing</DialogTitle>
          <DialogDescription>
            Tell us what&apos;s wrong. You don&apos;t need an account.
          </DialogDescription>
        </DialogHeader>

        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium">What&apos;s wrong?</legend>
          {REPORT_REASON_ORDER.map((value) => (
            <label
              key={value}
              className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5"
            >
              <input
                type="radio"
                name={`${id}-reason`}
                value={value}
                checked={reason === value}
                onChange={() => setReason(value)}
                className="size-4 accent-primary"
              />
              {REPORT_REASON_LABELS[value]}
            </label>
          ))}
        </fieldset>

        <div className="space-y-1.5">
          <Label htmlFor={`${id}-details`}>Details (optional)</Label>
          <Textarea
            id={`${id}-details`}
            rows={3}
            maxLength={MAX_REPORT_DETAILS}
            aria-describedby={`${id}-count`}
            value={details}
            onChange={(event) => setDetails(event.target.value)}
          />
          <p id={`${id}-count`} className="text-right text-xs text-muted-foreground">
            {details.length}/{MAX_REPORT_DETAILS}
          </p>
        </div>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <p className="text-xs text-muted-foreground">
          We use your report only to review this listing. The seller isn&apos;t told who reported
          it. See our{" "}
          <Link href="/privacy" className="underline underline-offset-4">
            privacy policy
          </Link>
          .
        </p>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? "Sending…" : "Send report"}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
