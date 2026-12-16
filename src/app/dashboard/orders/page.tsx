"use client";

import Link from "next/link";
import { useState } from "react";

import { RequireAuth } from "@/components/require-auth";
import { OrderStatusBadge } from "@/components/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { billingApi } from "@/lib/api/endpoints";
import { formatDateTime, formatRupees } from "@/lib/format";
import { useAsync } from "@/lib/use-async";

export default function OrdersPage() {
  return (
    <RequireAuth ownerOnly>
      <OrdersView />
    </RequireAuth>
  );
}

function OrdersView() {
  const [page, setPage] = useState(0);
  const { data, error, loading } = useAsync(() => billingApi.orders(page), [page]);

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Orders and invoices</h1>
          <p className="text-sm text-muted-foreground">
            A paid order has a GST invoice. An order stays &ldquo;awaiting payment&rdquo; until the
            payment provider confirms it.
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href="/dashboard/plans">Plans</Link>
        </Button>
      </div>

      {error && (
        <Alert variant="destructive" className="mb-4">
          <AlertTitle>Could not load your orders</AlertTitle>
          <AlertDescription>{error.userMessage}</AlertDescription>
        </Alert>
      )}

      {loading && !data ? (
        <Skeleton className="h-48 w-full" />
      ) : data && data.content.length > 0 ? (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Package</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Created</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.content.map((order) => (
                <TableRow key={order.id}>
                  <TableCell className="font-medium">{order.packageName}</TableCell>
                  <TableCell>
                    <OrderStatusBadge status={order.status} />
                  </TableCell>
                  <TableCell className="text-right">{formatRupees(order.amountRupees)}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {formatDateTime(order.createdAt)}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button asChild variant="ghost" size="sm">
                      <Link href={`/dashboard/orders/${order.id}`}>
                        {order.status === "PAID" ? "Invoice" : "View"}
                      </Link>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          {data.totalPages > 1 && (
            <div className="mt-6 flex items-center justify-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page === 0}
                onClick={() => setPage((current) => current - 1)}
              >
                Previous
              </Button>
              <span className="px-3 text-sm text-muted-foreground">
                Page {data.page + 1} of {data.totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={!data.hasNext}
                onClick={() => setPage((current) => current + 1)}
              >
                Next
              </Button>
            </div>
          )}
        </>
      ) : (
        <div className="rounded-lg border border-dashed py-16 text-center">
          <p className="font-medium">No orders yet</p>
          <Button asChild className="mt-4">
            <Link href="/dashboard/plans">See plans</Link>
          </Button>
        </div>
      )}
    </div>
  );
}
