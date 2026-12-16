"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { ApiError } from "@/lib/api/client";
import { billingApi } from "@/lib/api/endpoints";
import { track } from "@/lib/analytics";

import { pendingCheckouts, type StoredCheckout } from "./checkout";
import { useCheckoutScriptUrl } from "./checkout-script-context";
import { openPaymentWindow } from "./gateway";

export function orderPath(orderId: string, confirming = false): string {
  return `/dashboard/orders/${orderId}${confirming ? "?confirming=1" : ""}`;
}

/**
 * Opens the payment window for an order and takes the buyer to the order
 * page however it ends: paid (after asking the server to confirm), failed,
 * or closed. `pay` answers false when this gateway has no window.
 */
export function usePayOrder() {
  const router = useRouter();
  const [opening, setOpening] = useState(false);
  const scriptUrl = useCheckoutScriptUrl();

  async function pay(checkout: StoredCheckout): Promise<boolean> {
    const { orderId } = checkout;
    setOpening(true);
    try {
      return await openPaymentWindow(
        checkout,
        {
          onPaid: (body) => {
            billingApi
              .confirmOrder(orderId, body)
              .catch((caught: unknown) => {
                if (caught instanceof ApiError && caught.isSessionExpired) return;
                toast.error(
                  "We couldn't confirm the payment from here. If money left your account, this order updates on its own.",
                );
              })
              .finally(() => {
                pendingCheckouts.drop(orderId);
                router.push(orderPath(orderId, true));
              });
          },
          onFailed: (reasonCode) => {
            track("payment_failed", { reason_code: reasonCode });
            router.push(orderPath(orderId));
          },
          onClosed: () => router.push(orderPath(orderId)),
        },
        scriptUrl,
      );
    } catch {
      toast.error("Could not open the payment window. Check your connection and try again.");
      return false;
    } finally {
      setOpening(false);
    }
  }

  return { pay, opening };
}
