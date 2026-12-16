"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, use, useEffect, useState } from "react";
import { ArrowLeft, Download, Printer } from "lucide-react";
import { toast } from "sonner";

import { DeliveryPanel } from "@/components/dashboard/delivery/delivery-panel";
import { RequireAuth } from "@/components/require-auth";
import { OrderStatusBadge } from "@/components/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError } from "@/lib/api/client";
import { billingApi } from "@/lib/api/endpoints";
import type { CreditNote, InvoiceResponse, OrderResponse } from "@/lib/api/types";
import { gstStateName } from "@/lib/account";
import { filenameFromContentDisposition, invoicePdfFilename, saveBlob } from "@/lib/download";
import { creditReasonLabel } from "@/lib/delivery";
import { formatDateTime, formatPaise, formatRupees, humanise } from "@/lib/format";
import { useAsync } from "@/lib/use-async";
import { pendingOrders, planItem, track } from "@/lib/analytics";
import { paidPlansEnabled } from "@/lib/paid-plans";
import {
  CONFIRM_POLL_LIMIT_MS,
  CONFIRM_POLL_MS,
  PENDING_POLL_MS,
  opensPaymentWindow,
  orderStateView,
  pendingCheckouts,
  stillPending,
  storedCheckout,
  type OrderAction,
  type StoredCheckout,
} from "@/lib/payments/checkout";
import { orderPath, usePayOrder } from "@/lib/payments/use-pay-order";

/** Packages whose placement shows on a city's home page. */
const CITY_HOME_PACKAGES = new Set(["AUDIENCE_MAXIMIZER", "BOOST_CITY_HOME"]);

export default function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);

  return (
    <RequireAuth ownerOnly>
      <Suspense>
        <OrderView id={id} />
      </Suspense>
    </RequireAuth>
  );
}

function OrderView({ id }: { id: string }) {
  // Set when the payment window reported a payment and sent the buyer here.
  const confirming = useSearchParams().get("confirming") === "1";
  const [tick, setTick] = useState(0);
  const { data: order, error, loading, reload } = useAsync(() => billingApi.order(id), [id, tick]);
  const pending = order ? stillPending(order.status) : false;
  // After a payment: every 3 s for at most 2 minutes, then say it is slow.
  const [slow, setSlow] = useState(false);

  // While the order is unpaid, keep asking: the status changes on the server
  // when the bank's confirmation arrives, and nothing tells the browser.
  useEffect(() => {
    if (!pending || slow) return;
    const interval = window.setInterval(
      () => setTick((current) => current + 1),
      confirming ? CONFIRM_POLL_MS : PENDING_POLL_MS,
    );
    return () => window.clearInterval(interval);
  }, [pending, slow, confirming]);

  useEffect(() => {
    if (!confirming || !pending) return;
    const timeout = window.setTimeout(() => setSlow(true), CONFIRM_POLL_LIMIT_MS);
    return () => window.clearTimeout(timeout);
  }, [confirming, pending]);

  // The first time an order this browser checked out is seen paid, report the
  // purchase. pendingOrders.take answers true once per order.
  const paidOrder = order?.status === "PAID" ? order : null;
  useEffect(() => {
    if (!paidOrder || !pendingOrders.take(paidOrder.id)) return;
    track("purchase", {
      transaction_id: paidOrder.id,
      currency: paidOrder.currency,
      value: paidOrder.amountRupees,
      coupon: paidOrder.couponCode ?? undefined,
      items: [planItem(paidOrder, paidOrder.amountRupees)],
    });
  }, [paidOrder]);

  if (loading && !order) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-8">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (error && !order && error.status === 404) {
    // Someone else's order reads exactly like one that does not exist.
    return (
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-8">
        <h1 className="text-2xl font-semibold">Order not found</h1>
        <p className="text-sm text-muted-foreground">
          There is no order at this address in your account.
        </p>
        <Button asChild variant="outline">
          <Link href="/dashboard/orders">See your orders</Link>
        </Button>
      </div>
    );
  }

  if (error && !order) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-8">
        <Alert variant="destructive">
          <AlertTitle>Could not load this order</AlertTitle>
          <AlertDescription>{error.userMessage}</AlertDescription>
        </Alert>
      </div>
    );
  }

  if (!order) return null;

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <Button asChild variant="ghost" size="sm" className="print:hidden">
        <Link href="/dashboard/orders">
          <ArrowLeft className="size-4" />
          All orders
        </Link>
      </Button>

      <h1 className="text-2xl font-semibold print:hidden">Order</h1>

      <OrderSummary
        order={order}
        confirming={confirming}
        slow={slow}
        onCheckAgain={() => {
          setSlow(false);
          reload();
        }}
        onChanged={reload}
      />

      {(order.placements?.length ?? 0) > 0 && (
        <DeliveryPanel
          orderId={order.id}
          pausedFrom={Object.fromEntries(
            (order.placements ?? []).map((placement) => [
              placement.placementId,
              placement.pausedFrom ?? null,
            ]),
          )}
        />
      )}

      {(order.creditNotes?.length ?? 0) > 0 && <CreditNotes notes={order.creditNotes ?? []} />}

      {/* A refunded order keeps its invoice; the credit note above offsets it. */}
      {(order.status === "PAID" || order.status === "REFUNDED") && <Invoice orderId={order.id} />}
    </div>
  );
}

/** Credit notes for boosts ended early (F-09): the unused days, credited. */
function CreditNotes({ notes }: { notes: CreditNote[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Credit notes</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="divide-y text-sm">
          {notes.map((note) => (
            <li key={note.number} className="flex flex-wrap justify-between gap-2 py-2">
              <span>
                <span className="font-medium">{note.number}</span>
                <span className="block text-xs text-muted-foreground">
                  {formatDateTime(note.issuedAt)}
                  {note.reason ? ` · ${creditReasonLabel(note.reason)}` : ""}
                </span>
              </span>
              <span className="font-semibold tabular-nums">{formatRupees(note.amount)}</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function OrderSummary({
  order,
  confirming,
  slow,
  onCheckAgain,
  onChanged,
}: {
  order: OrderResponse;
  confirming: boolean;
  slow: boolean;
  onCheckAgain: () => void;
  onChanged: () => void;
}) {
  const paidPlans = paidPlansEnabled();
  // "Pay now" needs the checkout this browser started (kept for the session).
  // This renders only in the browser, after sign-in is known.
  const [stored] = useState<StoredCheckout | null>(() => pendingCheckouts.get(order.id));
  const canPay = Boolean(stored && opensPaymentWindow(stored.gateway));
  const view = orderStateView(order, { confirming, slow, canPay, paidPlans });

  return (
    <Card className="print:hidden">
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="text-base">{order.packageName}</CardTitle>
          <OrderStatusBadge status={order.status} />
        </div>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <Row label="Amount" value={formatRupees(order.amountRupees)} />
        {order.discountPaise > 0 && (
          <Row
            label="Discount"
            value={`${formatPaise(order.discountPaise)}${order.couponCode ? ` (${order.couponCode})` : ""}`}
          />
        )}
        <Row label="Created" value={formatDateTime(order.createdAt)} />
        {order.paidAt && <Row label="Paid" value={formatDateTime(order.paidAt)} />}
        {order.refundedAt && <Row label="Refunded" value={formatDateTime(order.refundedAt)} />}
        {order.city && <Row label="Scope" value={humanise(order.city)} />}
        {order.status === "PAID" && order.city && CITY_HOME_PACKAGES.has(order.packageCode) && (
          <Row
            label="Live on"
            value={
              <Link
                href={`/city/${order.city.toLowerCase()}`}
                className="underline underline-offset-4"
              >
                the {humanise(order.city)} home page
              </Link>
            }
          />
        )}
        <Row label="Order" value={<span className="font-mono text-xs">{order.id}</span>} />

        {view && (
          <Alert variant={view.tone === "error" ? "destructive" : "default"}>
            <AlertTitle>{view.title}</AlertTitle>
            <AlertDescription>
              <p>{view.body}</p>
              {slow && stillPending(order.status) && (
                <Button variant="outline" size="sm" className="mt-2" onClick={onCheckAgain}>
                  Check again
                </Button>
              )}
            </AlertDescription>
          </Alert>
        )}
        {view && view.actions.length > 0 && (
          <OrderActions
            order={order}
            actions={view.actions}
            stored={stored}
            onChanged={onChanged}
          />
        )}
      </CardContent>
    </Card>
  );
}

/** Pay now, cancel, or try again with a new order (F-12). */
function OrderActions({
  order,
  actions,
  stored,
  onChanged,
}: {
  order: OrderResponse;
  actions: OrderAction[];
  stored: StoredCheckout | null;
  onChanged: () => void;
}) {
  const router = useRouter();
  const { pay, opening } = usePayOrder();
  const [busy, setBusy] = useState<OrderAction | null>(null);

  function refused(caught: unknown, fallback: string) {
    if (caught instanceof ApiError && caught.isSessionExpired) return;
    toast.error(caught instanceof ApiError ? caught.userMessage : fallback);
  }

  async function cancel() {
    setBusy("cancel");
    try {
      await billingApi.cancelOrder(order.id);
      pendingCheckouts.drop(order.id);
      toast.success("Order cancelled. Nothing was charged.");
    } catch (caught) {
      // Paid or expired in the meantime (409): the page shows what it is now.
      refused(caught, "Could not cancel this order");
    } finally {
      setBusy(null);
      onChanged();
    }
  }

  async function retry() {
    setBusy("retry");
    track("payment_retry", {});
    try {
      const created = await billingApi.retryOrder(order.id);
      pendingOrders.remember(created.orderId);
      track("begin_checkout", {
        currency: created.currency,
        value: created.amountPaise / 100,
        coupon: created.couponCode ?? undefined,
        items: [
          planItem({ ...created, packageName: order.packageName }, created.amountPaise / 100),
        ],
      });
      const checkout = storedCheckout(created, order.packageName);
      if (checkout) pendingCheckouts.save(checkout);
      if (!checkout || !opensPaymentWindow(checkout.gateway) || !(await pay(checkout))) {
        router.push(orderPath(created.orderId));
      }
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === "order_not_retryable") {
        // Already retried (DEC-92), or no longer retryable: the page shows why.
        toast.error("This order can't be retried. Pay the newer order in your orders.");
        onChanged();
        return;
      }
      refused(caught, "Could not start a new order");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-wrap gap-2">
      {actions.includes("pay") && stored && (
        <Button disabled={opening || busy !== null} onClick={() => void pay(stored)}>
          {opening ? "Opening payment…" : "Pay now"}
        </Button>
      )}
      {actions.includes("retry") && (
        <Button disabled={busy !== null || opening} onClick={() => void retry()}>
          {busy === "retry" ? "Starting…" : "Try again"}
        </Button>
      )}
      {actions.includes("cancel") && (
        <Button variant="outline" disabled={busy !== null || opening} onClick={() => void cancel()}>
          {busy === "cancel" ? "Cancelling…" : "Cancel order"}
        </Button>
      )}
    </div>
  );
}

function Invoice({ orderId }: { orderId: string }) {
  const { data: invoice, error, loading } = useAsync(() => billingApi.invoice(orderId), [orderId]);
  const [downloading, setDownloading] = useState(false);

  async function downloadPdf(invoiceNumber: string) {
    setDownloading(true);
    try {
      const file = await billingApi.invoicePdf(orderId);
      saveBlob(
        file.blob,
        filenameFromContentDisposition(file.contentDisposition, invoicePdfFilename(invoiceNumber)),
      );
    } catch (caught) {
      if (caught instanceof ApiError && caught.isSessionExpired) return;
      toast.error("Could not download the invoice. Try again in a moment.");
    } finally {
      setDownloading(false);
    }
  }

  if (loading && !invoice) return <Skeleton className="h-64 w-full" />;
  if (error) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Could not load the invoice</AlertTitle>
        <AlertDescription>{error.userMessage}</AlertDescription>
      </Alert>
    );
  }
  if (!invoice) return null;

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4">
        <div>
          <CardTitle className="text-base">Tax invoice {invoice.invoiceNumber}</CardTitle>
          <p className="text-xs text-muted-foreground">
            FY {invoice.financialYear} · issued {formatDateTime(invoice.issuedAt)}
          </p>
        </div>
        <div className="flex gap-2 print:hidden">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void downloadPdf(invoice.invoiceNumber)}
            disabled={downloading}
          >
            <Download className="size-4" />
            {downloading ? "Downloading…" : "Download PDF"}
          </Button>
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="size-4" />
            Print
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <Row label="Item" value={invoice.packageName} />
        <Row
          label="Supply"
          value={`${humanise(invoice.supplyType)} · place of supply ${stateLabel(invoice.placeOfSupply)}`}
        />
        <Row label="Seller state" value={stateLabel(invoice.sellerState)} />
        <Row label="Your GSTIN" value={invoice.buyerGstin || "None (B2C invoice)"} />
        <Separator />
        <InvoiceLines invoice={invoice} />
        <p className="text-xs text-muted-foreground print:hidden">
          An issued invoice can&apos;t be changed. Your{" "}
          <Link href="/account#billing" className="underline underline-offset-4">
            billing details
          </Link>{" "}
          apply to your next purchase.
        </p>
      </CardContent>
    </Card>
  );
}

/** "Karnataka (29)" for a GST State code; anything else as it came. */
function stateLabel(code: string): string {
  const name = gstStateName(code);
  return name && name !== code ? `${name} (${code})` : code;
}

/**
 * The GST split. Prices are GST-inclusive, so these lines add up to the total
 * exactly; the API guarantees that to the paisa, which is why the split is
 * read rather than recomputed here.
 */
function InvoiceLines({ invoice }: { invoice: InvoiceResponse }) {
  const half = invoice.gstRatePercent / 2;
  return (
    <div className="space-y-2">
      {invoice.discountPaise > 0 && (
        <>
          <Row label="List price" value={formatPaise(invoice.listPricePaise)} />
          <Row
            label={`Discount${invoice.couponCode ? ` (${invoice.couponCode})` : ""}`}
            value={`− ${formatPaise(invoice.discountPaise)}`}
          />
        </>
      )}
      <Row label="Taxable value" value={formatPaise(invoice.taxablePaise)} />
      {invoice.cgstPaise > 0 && (
        <Row label={`CGST @ ${half}%`} value={formatPaise(invoice.cgstPaise)} />
      )}
      {invoice.sgstPaise > 0 && (
        <Row label={`SGST @ ${half}%`} value={formatPaise(invoice.sgstPaise)} />
      )}
      {invoice.igstPaise > 0 && (
        <Row label={`IGST @ ${invoice.gstRatePercent}%`} value={formatPaise(invoice.igstPaise)} />
      )}
      <Separator />
      <Row
        label="Total"
        value={<span className="font-semibold">{formatRupees(invoice.totalRupees)}</span>}
      />
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right">{value}</span>
    </div>
  );
}
