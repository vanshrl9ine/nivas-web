"use client";

/**
 * Opens the payment gateway's Standard Checkout window (§3.14, DEC-04). Card
 * details are typed into the gateway's own window, never into Nivas. The
 * script comes from `NEXT_PUBLIC_RAZORPAY_CHECKOUT_URL` (the CSP allows that
 * origin only while paid plans are on); e2e points it at the local stand-in.
 */
import type { ConfirmPaymentRequest } from "@/lib/api/types";
import { DEFAULT_CHECKOUT_URL } from "@/lib/security/headers";

import {
  confirmBody,
  failureCode,
  opensPaymentWindow,
  type PaymentWindowResult,
  type StoredCheckout,
} from "./checkout";

interface PaymentWindowOptions {
  key: string;
  amount: number;
  currency: string;
  order_id: string;
  name: string;
  description: string;
  handler: (result: PaymentWindowResult) => void;
  modal: { ondismiss: () => void };
  theme?: { color: string };
}

interface PaymentWindow {
  open(): void;
  on(event: "payment.failed", handler: (response: { error?: unknown }) => void): void;
}

type PaymentWindowConstructor = new (options: PaymentWindowOptions) => PaymentWindow;

declare global {
  interface Window {
    Razorpay?: PaymentWindowConstructor;
  }
}

export function checkoutScriptUrl(): string {
  return process.env.NEXT_PUBLIC_RAZORPAY_CHECKOUT_URL || DEFAULT_CHECKOUT_URL;
}

let loading: Promise<PaymentWindowConstructor> | null = null;

function loadScript(): Promise<PaymentWindowConstructor> {
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  loading ??= new Promise<PaymentWindowConstructor>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = checkoutScriptUrl();
    script.async = true;
    script.onload = () =>
      window.Razorpay ? resolve(window.Razorpay) : reject(new Error("Payment window missing"));
    script.onerror = () => reject(new Error("Payment window did not load"));
    document.head.appendChild(script);
  }).catch((caught: unknown) => {
    // Let the next attempt load it again (a flaky connection, say).
    loading = null;
    document
      .querySelectorAll(`script[src="${checkoutScriptUrl()}"]`)
      .forEach((node) => node.remove());
    throw caught;
  });
  return loading;
}

export interface PaymentHandlers {
  /** The window reports a payment; confirm it with the server, then show the order. */
  onPaid: (body: ConfirmPaymentRequest) => void;
  /** A payment attempt failed (the window may stay open for another try). */
  onFailed: (reasonCode: string) => void;
  /** Closed without paying. */
  onClosed: () => void;
}

/**
 * Opens the payment window for a stored checkout. False when this gateway
 * has no window (the local one), so the caller keeps the plain order flow.
 * Throws when the window cannot be loaded.
 */
export async function openPaymentWindow(
  checkout: StoredCheckout,
  handlers: PaymentHandlers,
): Promise<boolean> {
  if (!opensPaymentWindow(checkout.gateway)) return false;
  const Gateway = await loadScript();
  const paymentWindow = new Gateway({
    key: checkout.gateway.keyId,
    amount: checkout.gateway.amountPaise,
    currency: checkout.gateway.currency,
    order_id: checkout.gateway.gatewayOrderId,
    name: "Nivas",
    description: checkout.packageName,
    handler: (result) => handlers.onPaid(confirmBody(result)),
    modal: { ondismiss: handlers.onClosed },
  });
  paymentWindow.on("payment.failed", (response) => handlers.onFailed(failureCode(response?.error)));
  paymentWindow.open();
  return true;
}
