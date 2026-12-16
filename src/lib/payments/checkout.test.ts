import { afterEach, describe, expect, it, vi } from "vitest";

import { ORDER_STATUSES, type CheckoutResponse } from "@/lib/api/types";

import {
  CONFIRMING_MESSAGE,
  CONFIRM_POLL_LIMIT_MS,
  CONFIRM_POLL_MS,
  confirmBody,
  failureCode,
  failureMessage,
  opensPaymentWindow,
  orderStateView,
  pendingCheckouts,
  stillPending,
  storedCheckout,
} from "./checkout";

const created: CheckoutResponse = {
  orderId: "o-1",
  gatewayOrderId: "order_abc",
  publicKey: "rzp_test_key",
  amountPaise: 49900,
  currency: "INR",
  packageCode: "LISTING_5",
  packageName: "Listing 5",
  listPricePaise: 49900,
  discountPaise: 0,
  couponCode: null,
  status: "PENDING",
  gateway: {
    name: "razorpay",
    keyId: "rzp_test_key",
    gatewayOrderId: "order_abc",
    amountPaise: 49900,
    currency: "INR",
  },
};

function fakeSessionStorage() {
  const store = new Map<string, string>();
  vi.stubGlobal("window", {
    sessionStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    },
  });
  return store;
}

afterEach(() => vi.unstubAllGlobals());

describe("payment window results", () => {
  it("maps the window's success to the confirm body", () => {
    expect(
      confirmBody({
        razorpay_order_id: "order_abc",
        razorpay_payment_id: "pay_1",
        razorpay_signature: "sig",
      }),
    ).toEqual({ gatewayOrderId: "order_abc", gatewayPaymentId: "pay_1", signature: "sig" });
  });

  it("keeps only a short code from a failure, never the description", () => {
    expect(failureCode({ reason: "payment_failed", description: "Card 4111 declined" })).toBe(
      "payment_failed",
    );
    expect(failureCode({ code: "BAD_REQUEST_ERROR" })).toBe("bad_request_error");
    expect(failureCode({ reason: "x".repeat(80) })).toHaveLength(40);
    expect(failureCode(undefined)).toBe("unknown");
    expect(failureCode({ reason: "a b/c" })).toBe("a_b_c");
  });
});

describe("storedCheckout and pendingCheckouts", () => {
  it("keeps the public gateway block, or builds it from the older fields", () => {
    expect(storedCheckout(created)).toEqual({
      orderId: "o-1",
      gateway: created.gateway,
      packageName: "Listing 5",
    });
    const legacy = storedCheckout({ ...created, gateway: undefined }, "Pack");
    expect(legacy?.gateway).toEqual(created.gateway);
    expect(legacy?.packageName).toBe("Pack");
    expect(storedCheckout({ ...created, gateway: undefined, gatewayOrderId: "" })).toBeNull();
  });

  it("remembers a checkout for this session, by order", () => {
    const store = fakeSessionStorage();
    const checkout = storedCheckout(created)!;
    pendingCheckouts.save(checkout);
    expect(pendingCheckouts.get("o-1")).toEqual(checkout);
    expect(pendingCheckouts.get("o-2")).toBeNull();
    expect([...store.values()].join()).not.toMatch(/secret/i);
    pendingCheckouts.drop("o-1");
    expect(pendingCheckouts.get("o-1")).toBeNull();
  });

  it("ignores a corrupt entry", () => {
    const store = fakeSessionStorage();
    store.set("nivas.checkout.o-1", "{not json");
    expect(pendingCheckouts.get("o-1")).toBeNull();
  });

  it("opens a window only for the real gateway", () => {
    expect(opensPaymentWindow(created.gateway)).toBe(true);
    expect(opensPaymentWindow({ ...created.gateway!, name: "mock" })).toBe(false);
    expect(opensPaymentWindow(undefined)).toBe(false);
  });
});

describe("orderStateView", () => {
  const order = (status: (typeof ORDER_STATUSES)[number], failureReason: string | null = null) => ({
    status,
    failureReason,
  });

  it("polls every 3 s for at most 2 minutes after a payment", () => {
    expect(CONFIRM_POLL_MS).toBe(3000);
    expect(CONFIRM_POLL_LIMIT_MS).toBe(120000);
    expect(orderStateView(order("PENDING"), { confirming: true })?.body).toBe(CONFIRMING_MESSAGE);
    expect(CONFIRMING_MESSAGE).toBe("We're confirming your payment with the bank…");
    const slow = orderStateView(order("PENDING"), { confirming: true, slow: true });
    expect(slow?.title).toBe("Still confirming your payment");
    expect(slow?.actions).toEqual([]);
  });

  it("offers pay and cancel on a pending order, pay only with a stored checkout", () => {
    expect(orderStateView(order("PENDING"), { canPay: true })?.actions).toEqual(["pay", "cancel"]);
    expect(orderStateView(order("PENDING"))?.actions).toEqual(["cancel"]);
    expect(orderStateView(order("CREATED"))?.title).toBe("Awaiting payment");
  });

  it("offers a retry on failed, expired and cancelled orders", () => {
    for (const status of ["FAILED", "EXPIRED", "CANCELLED"] as const) {
      expect(orderStateView(order(status))?.actions).toEqual(["retry"]);
    }
    expect(orderStateView(order("PAID"))?.actions).toEqual([]);
    expect(orderStateView(order("REFUNDED"))?.actions).toEqual([]);
  });

  it("does not offer a second retry on an order replaced by a retry (DEC-92)", () => {
    const view = orderStateView(order("CANCELLED", "retried"));
    expect(view?.title).toBe("Replaced by a newer order");
    expect(view?.actions).toEqual([]);
  });

  it("offers no way to pay with paid plans off", () => {
    expect(orderStateView(order("FAILED"), { paidPlans: false })?.actions).toEqual([]);
    expect(orderStateView(order("PENDING"), { paidPlans: false, canPay: true })?.actions).toEqual([
      "cancel",
    ]);
  });

  it("explains a failure from its code, with a safe default", () => {
    expect(orderStateView(order("FAILED", "payment_declined"))?.body).toBe(
      "Your bank declined the payment. Nothing was charged.",
    );
    expect(failureMessage("some_new_code")).toBe(
      "The payment did not go through. Nothing was charged.",
    );
  });

  it("has a title for every status and none of the developer words (T-12)", () => {
    const words = /\b(webhook|mock|provider|sandbox|stub|payload|gateway|API)\b/i;
    for (const status of ORDER_STATUSES) {
      for (const options of [{}, { confirming: true }, { confirming: true, slow: true }]) {
        const view = orderStateView(order(status, "payment_declined"), options);
        expect(view, status).not.toBeNull();
        expect(`${view?.title} ${view?.body}`).not.toMatch(words);
      }
    }
  });

  it("knows which orders can still change on their own", () => {
    expect(stillPending("PENDING")).toBe(true);
    expect(stillPending("CREATED")).toBe(true);
    expect(stillPending("PAID")).toBe(false);
  });
});
