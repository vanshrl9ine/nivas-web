/**
 * Paying for an order (F-12, §3.14): what the order page says in each state,
 * the checkout kept for "Pay now", and the mapping from the payment window's
 * result to `POST /orders/{id}/confirm`.
 *
 * The server never fulfils from the browser's word: `confirm` only asks it to
 * verify the signature and reconcile; the order page then reads the status.
 */
import type {
  CheckoutGateway,
  CheckoutResponse,
  ConfirmPaymentRequest,
  OrderResponse,
  OrderStatus,
} from "@/lib/api/types";

/** After a payment, the order page asks every 3 s for at most 2 minutes. */
export const CONFIRM_POLL_MS = 3_000;
export const CONFIRM_POLL_LIMIT_MS = 120_000;
/** An order left unpaid is re-read less often; it expires after 30 minutes. */
export const PENDING_POLL_MS = 5_000;

export const CONFIRMING_MESSAGE = "We're confirming your payment with the bank…";

/** What the payment window hands its success handler. */
export interface PaymentWindowResult {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

export function confirmBody(result: PaymentWindowResult): ConfirmPaymentRequest {
  return {
    gatewayOrderId: result.razorpay_order_id,
    gatewayPaymentId: result.razorpay_payment_id,
    signature: result.razorpay_signature,
  };
}

/**
 * A short code for `payment_failed`, from the payment window's error. Only a
 * code ever goes to analytics: the description can carry card or bank text.
 */
export function failureCode(error: unknown): string {
  const record = (error ?? {}) as { reason?: unknown; code?: unknown };
  const raw = typeof record.reason === "string" && record.reason ? record.reason : record.code;
  const code = typeof raw === "string" ? raw.toLowerCase().replace(/[^a-z0-9_]/g, "_") : "";
  return code.slice(0, 40) || "unknown";
}

// -- the checkout kept for "Pay now" -------------------------------------------

/** What reopening the payment window needs; public values only (no secrets). */
export interface StoredCheckout {
  orderId: string;
  gateway: CheckoutGateway;
  packageName: string;
}

const STORE_PREFIX = "nivas.checkout.";

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

export function storedCheckout(
  created: CheckoutResponse,
  packageName = created.packageName,
): StoredCheckout | null {
  const gateway =
    created.gateway ??
    (created.gatewayOrderId && created.publicKey
      ? {
          name: "razorpay" as const,
          keyId: created.publicKey,
          gatewayOrderId: created.gatewayOrderId,
          amountPaise: created.amountPaise,
          currency: created.currency,
        }
      : null);
  return gateway ? { orderId: created.orderId, gateway, packageName } : null;
}

export const pendingCheckouts = {
  save(checkout: StoredCheckout): void {
    try {
      storage()?.setItem(STORE_PREFIX + checkout.orderId, JSON.stringify(checkout));
    } catch {
      // Full or blocked storage: "Pay now" is simply not offered later.
    }
  },
  get(orderId: string): StoredCheckout | null {
    try {
      const raw = storage()?.getItem(STORE_PREFIX + orderId);
      const parsed = raw ? (JSON.parse(raw) as StoredCheckout) : null;
      return parsed?.orderId === orderId && parsed.gateway?.gatewayOrderId ? parsed : null;
    } catch {
      return null;
    }
  },
  drop(orderId: string): void {
    try {
      storage()?.removeItem(STORE_PREFIX + orderId);
    } catch {
      // Nothing to do.
    }
  },
};

/** Opens a real payment window; the local gateway keeps the plain order flow. */
export function opensPaymentWindow(gateway: CheckoutGateway | null | undefined): boolean {
  return gateway?.name === "razorpay";
}

// -- the order page in each state ------------------------------------------------

export type OrderAction = "pay" | "cancel" | "retry";

export interface OrderStateView {
  title: string;
  body: string;
  tone: "info" | "success" | "warning" | "error";
  actions: OrderAction[];
}

const FAILURE_COPY: Record<string, string> = {
  payment_declined: "Your bank declined the payment. Nothing was charged.",
  payment_failed: "The payment did not go through. Nothing was charged.",
  insufficient_funds: "The payment was declined for insufficient funds. Nothing was charged.",
  payment_cancelled: "The payment was cancelled. Nothing was charged.",
  authentication_failed: "The bank could not verify the payment. Nothing was charged.",
};

/** The sentence for a failed order: a known code, else a safe general line. */
export function failureMessage(reason: string | null | undefined): string {
  return (reason && FAILURE_COPY[reason]) || FAILURE_COPY.payment_failed;
}

function isAwaiting(status: OrderStatus): boolean {
  return status === "PENDING" || status === "CREATED";
}

/**
 * Title, sentence and actions for an order. `confirming` is set after the
 * payment window reported success, until the order is no longer pending;
 * `slow` once that has taken longer than the 2-minute wait.
 */
export function orderStateView(
  order: Pick<OrderResponse, "status" | "failureReason">,
  options: { confirming?: boolean; slow?: boolean; canPay?: boolean; paidPlans?: boolean } = {},
): OrderStateView | null {
  const { confirming = false, slow = false, canPay = false, paidPlans = true } = options;
  const retry: OrderAction[] = paidPlans ? ["retry"] : [];

  if (isAwaiting(order.status)) {
    if (confirming) {
      return slow
        ? {
            title: "Still confirming your payment",
            body: "This is taking longer than usual. If money left your account, this order updates on its own once the bank confirms it, and you are charged only once.",
            tone: "warning",
            actions: [],
          }
        : { title: "Confirming your payment", body: CONFIRMING_MESSAGE, tone: "info", actions: [] };
    }
    return {
      title: "Awaiting payment",
      body: "Nothing has been charged yet. Pay to start your plan, or cancel this order. An unpaid order expires after 30 minutes.",
      tone: "info",
      actions: [...(canPay && paidPlans ? (["pay"] as const) : []), "cancel"],
    };
  }

  switch (order.status) {
    case "PAID":
      return {
        title: "Paid",
        body: "Thank you. Your purchase is active and the tax invoice is below.",
        tone: "success",
        actions: [],
      };
    case "FAILED":
      return {
        title: "Payment failed",
        body: failureMessage(order.failureReason),
        tone: "error",
        actions: retry,
      };
    case "EXPIRED":
      return {
        title: "Order expired",
        body: "This order was not paid within 30 minutes, so it expired and anything it held was released. Nothing was charged.",
        tone: "warning",
        actions: retry,
      };
    case "CANCELLED":
      // Retrying a failed order cancels it in favour of the new one (DEC-92):
      // that newer order is the one to pay, and this one cannot be retried again.
      if (order.failureReason === "retried") {
        return {
          title: "Replaced by a newer order",
          body: "You tried again, so this order was closed and a new one opened. Pay the newer order in your orders. Nothing was charged on this one.",
          tone: "info",
          actions: [],
        };
      }
      return {
        title: "Order cancelled",
        body: "You cancelled this order. Nothing was charged.",
        tone: "warning",
        actions: retry,
      };
    case "REFUND_DUE":
      return {
        title: "Refund on its way",
        body: "The payment went through but what it bought could not be delivered, usually because the slot sold while you were paying. We're refunding the full amount to the way you paid.",
        tone: "warning",
        actions: [],
      };
    case "REFUNDED":
      return {
        title: "Refunded",
        body: "The full amount was refunded to the way you paid. Refunds can take 5–7 working days to show in your account.",
        tone: "info",
        actions: [],
      };
    default:
      return null;
  }
}

/** An order whose status can still change on its own. */
export function stillPending(status: OrderStatus): boolean {
  return isAwaiting(status);
}
