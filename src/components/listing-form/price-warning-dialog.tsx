"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ListingType, PublishWarning } from "@/lib/api/types";
import { formatPriceFor } from "@/lib/format";

/**
 * The server's `422 publish_warning` (F-26): the price is far from what
 * similar homes nearby ask. The seller either fixes it or confirms, and a
 * confirmed listing goes live and is reviewed.
 */
export function PriceWarningDialog({
  warnings,
  listingType,
  price,
  publishing,
  onFix,
  onConfirm,
}: {
  /** Null keeps the dialog closed. */
  warnings: readonly PublishWarning[] | null;
  listingType: ListingType;
  price: number;
  /** Publishing, rather than saving a draft: changes the button's words. */
  publishing: boolean;
  onFix: () => void;
  onConfirm: () => void;
}) {
  const outlier = warnings?.find((warning) => warning.code === "PRICE_OUTLIER");
  return (
    <Dialog open={warnings !== null} onOpenChange={(open) => !open && onFix()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Check the price</DialogTitle>
          <DialogDescription>
            {priceWarningText(price, listingType, outlier?.median ?? null)}
          </DialogDescription>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          If it is right, carry on: the listing {publishing ? "goes live" : "is saved"} and our team
          takes a quick look at it.
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={onFix}>
            Change the price
          </Button>
          <Button onClick={onConfirm}>{publishing ? "Publish anyway" : "Save anyway"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** "₹2,000/month is far from the ₹52,000/month similar homes nearby usually ask." */
export function priceWarningText(
  price: number,
  listingType: ListingType,
  median: number | null,
): string {
  const asked = formatPriceFor(price, listingType);
  return median
    ? `${asked} is far from the ${formatPriceFor(median, listingType)} that similar homes nearby usually ask. A typo, such as a missing zero, is the usual reason.`
    : `${asked} is far from what similar homes nearby usually ask. A typo, such as a missing zero, is the usual reason.`;
}
