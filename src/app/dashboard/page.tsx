"use client";

import Link from "next/link";
import { useState } from "react";
import { Eye, ImageIcon, MessageSquare, Plus } from "lucide-react";

import {
  CloseListingDialog,
  type ClosableListing,
} from "@/components/listing/close-listing-dialog";
import { PerformanceCard } from "@/components/dashboard/performance-card";
import { SellerZeroState } from "@/components/dashboard/seller-zero-state";
import { ExpiryNote } from "@/components/listing/expiry-note";
import { useListingActions } from "@/components/listing/use-listing-actions";
import { Pager } from "@/components/pager";
import { RequireAuth } from "@/components/require-auth";
import { StatusBadge } from "@/components/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { billingApi, leadApi, propertyApi } from "@/lib/api/endpoints";
import type { LeadCounts, PropertyStatus } from "@/lib/api/types";
import { formatDate, formatNumber, formatPriceFor, formatRelative, humanise } from "@/lib/format";
import { countIds, enquiryCountLabel } from "@/lib/enquiry-counts";
import { canRefresh, canRepost, canTransition, closeTargets } from "@/lib/listing-lifecycle";
import { PAID_PLANS_COMING_SOON, paidPlansEnabled } from "@/lib/paid-plans";
import { listingPath } from "@/lib/seo/urls";
import { useAsync } from "@/lib/use-async";

const TABS: { value: string; label: string; status?: PropertyStatus }[] = [
  { value: "all", label: "All" },
  { value: "DRAFT", label: "Drafts", status: "DRAFT" },
  { value: "PENDING_REVIEW", label: "Awaiting publish", status: "PENDING_REVIEW" },
  { value: "ACTIVE", label: "Live", status: "ACTIVE" },
  { value: "EXPIRED", label: "Expired", status: "EXPIRED" },
];

export default function DashboardPage() {
  return (
    <RequireAuth ownerOnly>
      <DashboardView />
    </RequireAuth>
  );
}

function DashboardView() {
  const [tab, setTab] = useState("all");
  const [page, setPage] = useState(0);
  const status = TABS.find((entry) => entry.value === tab)?.status;

  // Paged: the API returns 20 at a time, and an agent can have hundreds.
  const { data, error, loading, reload } = useAsync(
    () => propertyApi.listMine(status, page),
    [tab, page],
  );
  const [closing, setClosing] = useState<ClosableListing | null>(null);
  const { busyId, refresh, repost, changeStatus } = useListingActions(reload);

  // Enquiry counts for the listings on this page (BE3-05). Silent on failure:
  // the row then just links to its enquiries.
  const ids = countIds(data?.content.map((listing) => listing.id) ?? []);
  const counts = useAsync(
    () => (ids.length > 0 ? leadApi.counts(ids) : Promise.resolve<LeadCounts>({})),
    [ids.join(",")],
  );

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">My listings</h1>
          <p className="text-sm text-muted-foreground">
            Drafts stay private. A listing goes live once it is published, and expires unless you
            refresh it while it is still available.
          </p>
        </div>
        <Button asChild>
          <Link href="/dashboard/listings/new">
            <Plus className="size-4" />
            New listing
          </Link>
        </Button>
      </div>

      <PlanSummary />
      <PerformanceCard />

      <Tabs
        value={tab}
        onValueChange={(next) => {
          setTab(next);
          setPage(0);
        }}
        className="mb-6"
      >
        <TabsList>
          {TABS.map((entry) => (
            <TabsTrigger key={entry.value} value={entry.value}>
              {entry.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {error && (
        <Alert variant="destructive" className="mb-4">
          <AlertTitle>Could not load your listings</AlertTitle>
          <AlertDescription>{error.userMessage}</AlertDescription>
        </Alert>
      )}

      {loading && !data ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }, (_, index) => (
            <Skeleton key={index} className="h-24 w-full" />
          ))}
        </div>
      ) : data && data.content.length > 0 ? (
        <>
          <div className="space-y-3">
            {data.content.map((listing) => (
              <Card key={listing.id}>
                <CardContent className="flex flex-wrap items-center gap-4 p-4">
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex flex-wrap items-center gap-2">
                      <StatusBadge status={listing.status} />
                      <span className="text-xs text-muted-foreground">
                        {humanise(listing.propertyType)} ·{" "}
                        {listing.listingType === "RENT" ? "Rent" : "Sale"}
                      </span>
                    </div>
                    <Link
                      href={`/dashboard/listings/${listing.id}`}
                      className="line-clamp-1 font-medium underline-offset-4 hover:underline"
                    >
                      {listing.title}
                    </Link>
                    <div className="mt-1 flex flex-wrap gap-3 text-xs text-muted-foreground">
                      <span>{humanise(listing.city)}</span>
                      <span className="flex items-center gap-1">
                        <Eye className="size-3" aria-hidden />
                        {formatNumber(listing.viewCount)}{" "}
                        {listing.viewCount === 1 ? "view" : "views"}
                      </span>
                      <span className="flex items-center gap-1">
                        <ImageIcon className="size-3" aria-hidden />
                        {listing.imageCount} {listing.imageCount === 1 ? "photo" : "photos"}
                      </span>
                      <Link
                        href={`/dashboard/leads?propertyId=${listing.id}`}
                        className="flex items-center gap-1 underline-offset-4 hover:underline"
                      >
                        <MessageSquare className="size-3" aria-hidden />
                        {counts.data ? enquiryCountLabel(counts.data[listing.id]) : "Enquiries"}
                      </Link>
                      <span>Updated {formatRelative(listing.updatedAt)}</span>
                      <ExpiryNote status={listing.status} expiresAt={listing.expiresAt} />
                      {listing.closedReason && listing.status !== "EXPIRED" && (
                        <span>Closed: {humanise(listing.closedReason)}</span>
                      )}
                    </div>
                  </div>

                  <div className="text-right">
                    <div className="font-semibold">
                      {formatPriceFor(listing.price, listing.listingType)}
                    </div>
                  </div>

                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" size="sm">
                        Actions
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem asChild>
                        <Link href={`/dashboard/listings/${listing.id}`}>Edit</Link>
                      </DropdownMenuItem>
                      {listing.status === "ACTIVE" && (
                        <DropdownMenuItem asChild>
                          <Link href={listingPath(listing)}>View public page</Link>
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem asChild>
                        <Link href={`/dashboard/leads?propertyId=${listing.id}`}>Enquiries</Link>
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />

                      {/* Only transitions the backend's state machine allows. */}
                      {listing.status === "DRAFT" && (
                        <DropdownMenuItem
                          onClick={() => void changeStatus(listing.id, "PENDING_REVIEW")}
                        >
                          Submit for review
                        </DropdownMenuItem>
                      )}
                      {listing.status === "PENDING_REVIEW" && (
                        <DropdownMenuItem onClick={() => void changeStatus(listing.id, "ACTIVE")}>
                          Publish
                        </DropdownMenuItem>
                      )}
                      {canRefresh(listing.status) && (
                        <DropdownMenuItem
                          disabled={busyId === listing.id}
                          onClick={() => void refresh(listing.id)}
                        >
                          Refresh (still available)
                        </DropdownMenuItem>
                      )}
                      {canRepost(listing.status) && (
                        <DropdownMenuItem
                          disabled={busyId === listing.id}
                          onClick={() => void repost(listing.id)}
                        >
                          Repost
                        </DropdownMenuItem>
                      )}
                      {listing.status !== "DRAFT" && canTransition(listing.status, "DRAFT") && (
                        <DropdownMenuItem onClick={() => void changeStatus(listing.id, "DRAFT")}>
                          Back to draft
                        </DropdownMenuItem>
                      )}
                      {closeTargets(listing.status, listing.listingType).length > 0 && (
                        <DropdownMenuItem variant="destructive" onClick={() => setClosing(listing)}>
                          Close listing…
                        </DropdownMenuItem>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </CardContent>
              </Card>
            ))}
          </div>
          <Pager page={data.page} totalPages={data.totalPages} onPage={setPage} />
        </>
      ) : data && data.totalElements > 0 ? (
        // Past the last page, e.g. after closing the only listing on it.
        <div className="rounded-lg border border-dashed py-16 text-center">
          <p className="font-medium">No more listings on this page</p>
          <Button variant="outline" size="sm" className="mt-4" onClick={() => setPage(0)}>
            Back to the first page
          </Button>
        </div>
      ) : data && tab === "all" ? (
        // No listings at all: a new seller (F-34).
        <SellerZeroState />
      ) : (
        <div className="rounded-lg border border-dashed py-16 text-center">
          <p className="font-medium">
            Nothing under “{TABS.find((entry) => entry.value === tab)?.label}”
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Create a listing — it starts as a draft and stays private until you publish.
          </p>
          <Button asChild className="mt-4">
            <Link href="/dashboard/listings/new">
              <Plus className="size-4" />
              New listing
            </Link>
          </Button>
        </div>
      )}

      <CloseListingDialog
        listing={closing}
        onOpenChange={(open) => !open && setClosing(null)}
        onConfirm={(target, reason) =>
          closing ? changeStatus(closing.id, target, reason) : Promise.resolve(false)
        }
      />
    </div>
  );
}

/**
 * The plan line above the list. Publishing is refused once the plan's live
 * listings are used up, so saying so here beats discovering it as an error.
 * Silent on failure: the list below is what this page is for.
 */
function PlanSummary() {
  const { data } = useAsync(() => billingApi.entitlements(), []);
  if (!data) return null;

  const full = data.listingsRemaining <= 0;
  const paid = paidPlansEnabled();
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm">
      <span>
        <span className="font-medium">{data.packageName}</span>
        <span className="text-muted-foreground">
          {" · "}
          {data.listingsUsed} of {data.listingsAllowed} live listing
          {data.listingsAllowed === 1 ? "" : "s"} used
          {data.expiresAt && ` · until ${formatDate(data.expiresAt)}`}
        </span>
      </span>
      {paid ? (
        <Button asChild size="sm" variant={full ? "default" : "outline"}>
          <Link href="/dashboard/plans">
            {full ? "Upgrade to publish more" : "Plans and billing"}
          </Link>
        </Button>
      ) : (
        <span className="text-xs text-muted-foreground">
          {full
            ? `Your plan's live listings are used up. ${PAID_PLANS_COMING_SOON}.`
            : PAID_PLANS_COMING_SOON}
        </span>
      )}
    </div>
  );
}
