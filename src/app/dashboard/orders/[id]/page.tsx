"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { ArrowLeft, Printer } from "lucide-react";

import { RequireAuth } from "@/components/require-auth";
import { OrderStatusBadge } from "@/components/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { billingApi } from "@/lib/api/endpoints";
import type { InvoiceResponse, OrderResponse } from "@/lib/api/types";
import { formatDateTime, formatPaise, formatRupees, humanise } from "@/lib/format";
import { useAsync } from "@/lib/use-async";
import { pendingOrders, planItem, track } from "@/lib/analytics";

/** Packages whose placement shows on a city's home page. */
const CITY_HOME_PACKAGES = new Set(["AUDIENCE_MAXIMIZER", "BOOST_CITY_HOME"]);

/** How often an unpaid order is re-read while someone is looking at it. */
const POLL_MS = 5_000;

export default function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);

  return (
    <RequireAuth ownerOnly>
      <OrderView id={id} />
    </RequireAuth>
  );
}

function OrderView({ id }: { id: string }) {
  const [tick, setTick] = useState(0);
  const { data: order, error, loading } = useAsync(() => billingApi.order(id), [id, tick]);
  const awaiting = order?.status === "CREATED";

  // While the order is unpaid, keep asking: the status changes on the server
  // when the provider's webhook arrives, and nothing tells the browser.
  useEffect(() => {
    if (!awaiting) return;
    const interval = window.setInterval(() => setTick((current) => current + 1), POLL_MS);
    return () => window.clearInterval(interval);
  }, [awaiting]);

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

      <OrderSummary order={order} />

      {order.status === "PAID" && <Invoice orderId={order.id} />}
    </div>
  );
}

function OrderSummary({ order }: { order: OrderResponse }) {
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
              <Link href={`/city/${order.city.toLowerCase()}`} className="underline underline-offset-4">
                the {humanise(order.city)} home page
              </Link>
            }
          />
        )}
        <Row label="Order" value={<span className="font-mono text-xs">{order.id}</span>} />

        {order.status === "CREATED" && (
          <Alert>
            <AlertTitle>Awaiting payment</AlertTitle>
            <AlertDescription>
              Payment is confirmed only when the payment provider&apos;s webhook reaches Nivas. This
              page checks every few seconds; nothing is granted until then.
            </AlertDescription>
          </Alert>
        )}
        {order.status === "FAILED" && (
          <Alert variant="destructive">
            <AlertTitle>Payment failed</AlertTitle>
            <AlertDescription>
              {order.failureReason ?? "The provider reported the payment as failed."}
            </AlertDescription>
          </Alert>
        )}
        {order.status === "REFUND_DUE" && (
          <Alert>
            <AlertTitle>Refund on its way</AlertTitle>
            <AlertDescription>
              The payment went through but what it bought could not be delivered — usually because
              the slot sold while you were paying. The refund is being retried until the provider
              confirms it.
            </AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}

function Invoice({ orderId }: { orderId: string }) {
  const { data: invoice, error, loading } = useAsync(() => billingApi.invoice(orderId), [orderId]);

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
      <CardHeader className="flex flex-row items-start justify-between gap-4">
        <div>
          <CardTitle className="text-base">Tax invoice {invoice.invoiceNumber}</CardTitle>
          <p className="text-xs text-muted-foreground">
            FY {invoice.financialYear} · issued {formatDateTime(invoice.issuedAt)}
          </p>
        </div>
        <Button variant="outline" size="sm" className="print:hidden" onClick={() => window.print()}>
          <Printer className="size-4" />
          Print
        </Button>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <Row label="Item" value={invoice.packageName} />
        <Row label="Supply" value={`${humanise(invoice.supplyType)} · ${invoice.placeOfSupply}`} />
        <Row label="Seller state" value={invoice.sellerState} />
        <Separator />
        <InvoiceLines invoice={invoice} />
      </CardContent>
    </Card>
  );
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
