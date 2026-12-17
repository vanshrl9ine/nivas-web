"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertTriangle, Info } from "lucide-react";

import { RequireAuth } from "@/components/require-auth";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, randomUuid } from "@/lib/api/client";
import { billingApi, propertyApi } from "@/lib/api/endpoints";
import type { CheckoutResponse, EntitlementsResponse, PackageResponse } from "@/lib/api/types";
import {
  listingPackNotice,
  onPaidPlan,
  PLAN_FULL_CTA,
  planFullMessage,
  planIsFull,
  slotAvailability,
  type CheckoutNotice,
} from "@/lib/checkout-notice";
import { formatDate, formatPaise, formatRupees, humanise } from "@/lib/format";
import {
  PAID_PLANS_COMING_SOON,
  PAID_PLANS_COMING_SOON_DETAIL,
  paidPlansEnabled,
} from "@/lib/paid-plans";
import { INELIGIBLE_COPY, boostChoices } from "@/lib/boosts";
import { useAsync } from "@/lib/use-async";
import { pendingOrders, planItem, track } from "@/lib/analytics";
import { analyticsAttribution } from "@/lib/analytics/client-id";
import { opensPaymentWindow, pendingCheckouts, storedCheckout } from "@/lib/payments/checkout";
import { orderPath, usePayOrder } from "@/lib/payments/use-pay-order";

export default function PlansPage() {
  return (
    <RequireAuth ownerOnly>
      <PlansView />
    </RequireAuth>
  );
}

function PlansView() {
  // Off until a real payment gateway passes UAT (DEC-04): no prices, no Buy.
  const paid = paidPlansEnabled();
  const entitlements = useAsync(() => billingApi.entitlements(), []);
  const packages = useAsync(
    () => (paid ? billingApi.packages() : Promise.resolve<PackageResponse[]>([])),
    [paid],
  );

  useEffect(() => {
    if (!paid || !packages.data?.length) return;
    track("view_item_list", {
      item_list_name: "plans",
      items: packages.data.map((entry) => planItem(entry, entry.priceRupees)),
    });
  }, [paid, packages.data]);
  const [buying, setBuying] = useState<PackageResponse | null>(null);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Plans</h1>
          <p className="text-sm text-muted-foreground">
            Your plan decides how many listings can be live at once.
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href="/dashboard/orders">Orders and invoices</Link>
        </Button>
      </div>

      <Card className="mb-8">
        <CardHeader>
          <CardTitle className="text-base">Current plan</CardTitle>
        </CardHeader>
        <CardContent>
          {entitlements.error ? (
            <Alert variant="destructive">
              <AlertDescription>{entitlements.error.userMessage}</AlertDescription>
            </Alert>
          ) : !entitlements.data ? (
            <Skeleton className="h-16 w-full" />
          ) : (
            <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
              <div>
                <div className="text-lg font-semibold">{entitlements.data.packageName}</div>
                <div className="text-xs text-muted-foreground">
                  {entitlements.data.expiresAt
                    ? `Until ${formatDate(entitlements.data.expiresAt)}`
                    : "Does not expire"}
                </div>
              </div>
              <Figure
                label="Live listings"
                value={`${entitlements.data.listingsUsed} of ${entitlements.data.listingsAllowed}`}
              />
              <Figure label="Remaining" value={String(entitlements.data.listingsRemaining)} />
              {planIsFull(entitlements.data) && (
                <p role="status" className="basis-full text-sm" data-plan-full>
                  {planFullMessage(entitlements.data, paid)}
                </p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {!paid ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{PAID_PLANS_COMING_SOON}</CardTitle>
            <CardDescription>{PAID_PLANS_COMING_SOON_DETAIL}</CardDescription>
          </CardHeader>
          <CardFooter>
            {planIsFull(entitlements.data) ? (
              <Button asChild>
                <Link href="/dashboard">{PLAN_FULL_CTA}</Link>
              </Button>
            ) : (
              <Button asChild variant="outline">
                <Link href="/dashboard/listings/new">List a home for free</Link>
              </Button>
            )}
          </CardFooter>
        </Card>
      ) : (
        <>
          <h2 className="mb-3 font-semibold">Available</h2>
          {packages.error ? (
            <Alert variant="destructive">
              <AlertTitle>Could not load plans</AlertTitle>
              <AlertDescription>{packages.error.userMessage}</AlertDescription>
            </Alert>
          ) : !packages.data ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 3 }, (_, index) => (
                <Skeleton key={index} className="h-48 w-full" />
              ))}
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {packages.data
                // On a paid plan the free one is not something to choose.
                .filter((entry) => !(entry.pricePaise === 0 && onPaidPlan(entitlements.data)))
                .map((salesPackage) => (
                  <PackageCard
                    key={salesPackage.id}
                    salesPackage={salesPackage}
                    current={salesPackage.code === entitlements.data?.packageCode}
                    onBuy={() => setBuying(salesPackage)}
                  />
                ))}
            </div>
          )}
        </>
      )}

      <CheckoutDialog
        salesPackage={buying}
        current={entitlements.data}
        onOpenChange={(open) => !open && setBuying(null)}
      />
    </div>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="font-semibold">{value}</div>
    </div>
  );
}

function PackageCard({
  salesPackage,
  current,
  onBuy,
}: {
  salesPackage: PackageResponse;
  current: boolean;
  onBuy: () => void;
}) {
  // The free plan is granted automatically; checkout refuses it.
  const free = salesPackage.pricePaise === 0;

  return (
    <Card className="flex flex-col">
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="text-base">{salesPackage.name}</CardTitle>
          {current && <Badge variant="secondary">Current</Badge>}
        </div>
        <CardDescription>{humanise(salesPackage.packageType)}</CardDescription>
      </CardHeader>
      <CardContent className="flex-1 space-y-2 text-sm">
        <div className="text-2xl font-semibold">
          {free ? "Free" : formatRupees(salesPackage.priceRupees)}
        </div>
        {salesPackage.description && (
          <p className="text-muted-foreground">{salesPackage.description}</p>
        )}
        <ul className="space-y-1 text-muted-foreground">
          <li>{salesPackage.durationDays} days</li>
          {salesPackage.listingQuota != null && (
            <li>
              Up to {salesPackage.listingQuota} live listing
              {salesPackage.listingQuota === 1 ? "" : "s"}
            </li>
          )}
          {Object.entries(salesPackage.slotsPerSurface).map(([surface, slots]) => (
            <li key={surface}>
              {slots} slot{slots === 1 ? "" : "s"} on {humanise(surface).toLowerCase()}
            </li>
          ))}
        </ul>
      </CardContent>
      <CardFooter>
        {!free && (
          <Button className="w-full" onClick={onBuy}>
            {/* Buying the plan you are on extends it; say so. */}
            {current && salesPackage.packageType === "LISTING" ? "Extend" : "Buy"}
          </Button>
        )}
      </CardFooter>
    </Card>
  );
}

/**
 * Creates the order and opens the payment window for it (F-12). The order
 * page then says where the payment stands; nothing here claims success, since
 * an order is PAID only once the bank's confirmation reaches the server.
 * Where the gateway has no window (the local one), the dialog stops at the
 * created order and links to it.
 */
function CheckoutDialog({
  salesPackage,
  current,
  onOpenChange,
}: {
  salesPackage: PackageResponse | null;
  current: EntitlementsResponse | null;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={salesPackage !== null} onOpenChange={onOpenChange}>
      {salesPackage && (
        <CheckoutForm
          key={salesPackage.id}
          salesPackage={salesPackage}
          notice={listingPackNotice(salesPackage, current)}
          onClose={() => onOpenChange(false)}
        />
      )}
    </Dialog>
  );
}

function CheckoutForm({
  salesPackage,
  notice,
  onClose,
}: {
  salesPackage: PackageResponse;
  notice: CheckoutNotice | null;
  onClose: () => void;
}) {
  // Boosts and takeovers promote one live listing, so they need to know which.
  const needsListing = salesPackage.packageType !== "LISTING";
  // Every listing, so a draft or closed one shows why it cannot be picked (F-09).
  const mine = useAsync(
    () => (needsListing ? propertyApi.listMine(undefined, 0, 100) : Promise.resolve(null)),
    [needsListing],
  );
  const choices = boostChoices(mine.data?.content ?? []);
  const [propertyId, setPropertyId] = useState<string>("");
  // With the listing named, the API says whether it can take this package and
  // where it would show, with the slots left there (§3.14 preview).
  const forListing = useAsync(
    () =>
      needsListing && propertyId
        ? billingApi.packages(undefined, propertyId)
        : Promise.resolve(null),
    [needsListing, propertyId],
  );
  const offer = forListing.data?.find((entry) => entry.code === salesPackage.code) ?? null;
  const city = mine.data?.content.find((listing) => listing.id === propertyId)?.city ?? null;
  const ineligible = offer?.eligible === false ? (offer.ineligibleReason ?? "sold_out") : null;
  // Older servers send no preview: fall back to the slots left in the city.
  const slots = offer && !offer.preview?.length ? slotAvailability(offer) : null;
  const [couponCode, setCouponCode] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [order, setOrder] = useState<CheckoutResponse | null>(null);
  // One key per dialog: a double click or a retried request gets the same order.
  const [attemptKey] = useState(randomUuid);
  const { pay, opening } = usePayOrder();
  const router = useRouter();
  // A refusal (a pack too small for what is live, a sold-out slot, a bad
  // coupon) is shown in the dialog, where the buyer is deciding, not as a
  // toast that is gone before it is read.
  const [refusal, setRefusal] = useState<{ message: string; tooSmall: boolean } | null>(null);

  async function checkout() {
    setSubmitting(true);
    setRefusal(null);
    try {
      const created = await billingApi.checkout(
        {
          packageCode: salesPackage.code,
          propertyId: needsListing ? propertyId : null,
          listingId: needsListing ? propertyId : null,
          couponCode: couponCode.trim() || null,
          // GA's client id, only with analytics consent (BE2-26, DEC-89).
          ...analyticsAttribution(),
        },
        attemptKey,
      );
      pendingOrders.remember(created.orderId);
      track("begin_checkout", {
        currency: created.currency,
        value: created.amountPaise / 100,
        coupon: created.couponCode ?? undefined,
        item_category: salesPackage.packageType.toLowerCase(),
        items: [
          planItem(
            { ...created, packageType: salesPackage.packageType },
            created.amountPaise / 100,
          ),
        ],
      });
      const checkout = storedCheckout(created, salesPackage.name);
      if (checkout) pendingCheckouts.save(checkout);
      if (checkout && opensPaymentWindow(checkout.gateway)) {
        // Close the dialog first: its focus trap would keep the keyboard and
        // pointer away from the payment window. The window takes the buyer to
        // the order page however it ends; if it cannot open, go there now
        // ("Pay now" is offered on it).
        onClose();
        if (!(await pay(checkout))) router.push(orderPath(created.orderId));
        return;
      }
      setOrder(created);
    } catch (caught) {
      // Sold-out inventory, a used-up coupon, a listing that is not live, or a
      // listing pack smaller than what is live (409) all come back as
      // readable refusals.
      if (caught instanceof ApiError && caught.isSessionExpired) return;
      setRefusal({
        message: caught instanceof ApiError ? caught.userMessage : "Could not start checkout",
        // A pack smaller than what is live; not a sold-out slot or a package off sale.
        tooSmall:
          caught instanceof ApiError &&
          caught.status === 409 &&
          !["sold_out", "package_unavailable", "paid_plans_disabled"].includes(caught.code),
      });
    } finally {
      setSubmitting(false);
    }
  }

  if (order) {
    return (
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Order created</DialogTitle>
          <DialogDescription>
            {order.packageName} · {formatPaise(order.amountPaise)}
            {order.discountPaise > 0 &&
              ` (${formatPaise(order.discountPaise)} off with ${order.couponCode})`}
          </DialogDescription>
        </DialogHeader>
        <Alert>
          <Info className="size-4" />
          <AlertTitle>Awaiting payment</AlertTitle>
          <AlertDescription>
            Nothing has been charged yet. Your plan starts as soon as the payment is confirmed; the
            order page shows where it stands.
          </AlertDescription>
        </Alert>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button asChild>
            <Link href={`/dashboard/orders/${order.orderId}`}>Track this order</Link>
          </Button>
        </DialogFooter>
      </DialogContent>
    );
  }

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Buy {salesPackage.name}</DialogTitle>
        <DialogDescription>
          {formatRupees(salesPackage.priceRupees)} for {salesPackage.durationDays} days, GST
          included.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-4">
        {needsListing && (
          <div className="space-y-2">
            <Label htmlFor="checkout-listing">Listing to promote</Label>
            {mine.loading && !mine.data ? (
              <Skeleton className="h-9 w-full" />
            ) : choices.every((choice) => choice.blocked) ? (
              <p className="text-sm text-muted-foreground">
                You need a live listing to promote. Publish one first.
              </p>
            ) : (
              <Select value={propertyId} onValueChange={setPropertyId}>
                <SelectTrigger id="checkout-listing" className="w-full">
                  <SelectValue placeholder="Pick a live listing" />
                </SelectTrigger>
                <SelectContent>
                  {choices.map(({ listing, blocked }) => (
                    <SelectItem key={listing.id} value={listing.id} disabled={blocked !== null}>
                      <span className="truncate">{listing.title}</span>
                      {blocked && (
                        <span className="ml-1 text-xs text-muted-foreground">({blocked})</span>
                      )}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
        )}

        {propertyId && forListing.loading && !forListing.data && (
          <Skeleton className="h-12 w-full" />
        )}
        {ineligible && (
          <Alert variant="destructive">
            <AlertTriangle className="size-4" />
            <AlertTitle>This listing can&apos;t take {salesPackage.name}</AlertTitle>
            <AlertDescription>{INELIGIBLE_COPY[ineligible]}</AlertDescription>
          </Alert>
        )}
        {!ineligible && offer?.preview && offer.preview.length > 0 && (
          <ul className="space-y-1 rounded-md border p-3 text-sm">
            {offer.preview.map((entry) => (
              <li key={`${entry.surface}-${entry.scopeKey}`}>
                {entry.text}
                <span className="block text-xs text-muted-foreground">
                  {entry.freeSlots === 1 ? "1 slot" : `${entry.freeSlots} slots`} of{" "}
                  {entry.capacity} left in {entry.scopeName}.
                </span>
              </li>
            ))}
          </ul>
        )}

        {slots?.kind === "left" && (
          <p className="text-sm text-muted-foreground">
            {slots.count === 1 ? "1 slot" : `${slots.count} slots`} left in {city}.
          </p>
        )}
        {slots?.kind === "sold-out" && (
          <Alert variant="destructive">
            <AlertTriangle className="size-4" />
            <AlertTitle>Sold out in {city}</AlertTitle>
            <AlertDescription>
              Every slot for this package in {city} is taken. Pick a listing in another city, or try
              again when a slot frees up.
            </AlertDescription>
          </Alert>
        )}

        {notice && <PlanChangeNotice notice={notice} />}

        {refusal && (
          <Alert variant="destructive">
            <AlertTriangle className="size-4" />
            <AlertTitle>Checkout refused</AlertTitle>
            <AlertDescription>
              <p>{refusal.message}</p>
              {refusal.tooSmall && (
                <Link className="underline" href="/dashboard">
                  Go to my listings
                </Link>
              )}
            </AlertDescription>
          </Alert>
        )}

        <div className="space-y-2">
          <Label htmlFor="checkout-coupon">Coupon (optional)</Label>
          <Input
            id="checkout-coupon"
            maxLength={32}
            value={couponCode}
            onChange={(event) => setCouponCode(event.target.value)}
          />
        </div>
      </div>

      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          onClick={() => void checkout()}
          disabled={
            submitting ||
            opening ||
            (needsListing && !propertyId) ||
            notice?.kind === "too-small" ||
            slots?.kind === "sold-out" ||
            ineligible !== null
          }
        >
          {submitting || opening ? "Opening payment…" : "Continue to payment"}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

/** What this listing pack does to the current plan, before any money moves. */
function PlanChangeNotice({ notice }: { notice: CheckoutNotice }) {
  switch (notice.kind) {
    case "extend":
      return (
        <Alert>
          <Info className="size-4" />
          <AlertTitle>Extends your current plan</AlertTitle>
          <AlertDescription>
            Your plan runs on until {formatDate(notice.until.toISOString())}, counted from its
            current end date.
          </AlertDescription>
        </Alert>
      );
    case "replace":
      return (
        <Alert>
          <Info className="size-4" />
          <AlertTitle>Replaces {notice.currentName}</AlertTitle>
          <AlertDescription>
            {notice.daysLeft > 0
              ? `${notice.currentName} has ${notice.daysLeft} day${notice.daysLeft === 1 ? "" : "s"} left. They are not carried over: this pack starts when the payment is confirmed.`
              : "This pack starts when the payment is confirmed."}
          </AlertDescription>
        </Alert>
      );
    case "upgrade-from-free":
      return (
        <Alert>
          <Info className="size-4" />
          <AlertTitle>Replaces the {notice.currentName} plan</AlertTitle>
          <AlertDescription>This pack starts when the payment is confirmed.</AlertDescription>
        </Alert>
      );
    case "too-small":
      return (
        <Alert variant="destructive">
          <AlertTriangle className="size-4" />
          <AlertTitle>Too small for your live listings</AlertTitle>
          <AlertDescription>
            <p>
              You have {notice.live} live listings; this pack allows {notice.allowed}. Archive some
              first or choose a bigger pack.
            </p>
            <Link className="underline" href="/dashboard">
              Go to my listings
            </Link>
          </AlertDescription>
        </Alert>
      );
  }
}
