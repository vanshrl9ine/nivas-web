"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Download, Mail, MessageCircle, MessageSquare, Phone } from "lucide-react";
import { toast } from "sonner";

import { OpenLinkButton } from "@/components/contact/open-link-button";
import { FilterTabs } from "@/components/filter-tabs";
import { FollowUpPopover } from "@/components/leads/follow-up-popover";
import { LeadNotes } from "@/components/leads/lead-notes";
import { LeadStatsCard } from "@/components/leads/lead-stats-card";
import { RequireAuth } from "@/components/require-auth";
import { LeadStatusBadge } from "@/components/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { toastApiError } from "@/lib/api/toast-error";
import { leadApi } from "@/lib/api/endpoints";
import type { LeadResponse, LeadStatus } from "@/lib/api/types";
import { filenameFromContentDisposition, leadExportFilename, saveBlob } from "@/lib/download";
import { formatDateTime, formatRelative, humanise } from "@/lib/format";
import { leadSourceLabel, leadStatusOptions } from "@/lib/lead-status";
import { whatsappLink } from "@/lib/links";
import { dialPhone, displayPhone } from "@/lib/my-enquiries";
import { useAsync } from "@/lib/use-async";
import { track } from "@/lib/analytics";

type View = "all" | "due" | "scheduled";

const VIEWS: readonly { value: View; label: string }[] = [
  { value: "all", label: "All" },
  { value: "due", label: "Follow-ups due" },
  { value: "scheduled", label: "All follow-ups" },
];

export function LeadsPage() {
  const propertyId = useSearchParams().get("propertyId");
  return (
    <RequireAuth ownerOnly>
      {/* Keyed so that switching listing (or to all) starts again at page 1. */}
      <LeadsView key={propertyId ?? ""} propertyId={propertyId} />
    </RequireAuth>
  );
}

function LeadsView({ propertyId }: { propertyId: string | null }) {
  const [view, setView] = useState<View>("all");
  const [page, setPage] = useState(0);
  // Bumped after any change to a lead, so the list and the stats re-read.
  const [version, setVersion] = useState(0);
  const [exporting, setExporting] = useState(false);

  const { data, error, loading } = useAsync(() => {
    if (view === "due") return leadApi.followUps(true, page);
    if (view === "scheduled") return leadApi.followUps(false, page);
    return propertyId ? leadApi.forProperty(propertyId, page) : leadApi.inbox(page);
  }, [view, propertyId, page, version]);

  const changed = () => setVersion((current) => current + 1);

  function switchView(next: View) {
    setView(next);
    setPage(0);
  }

  async function updateStatus(leadId: string, status: LeadStatus) {
    try {
      await leadApi.updateStatus(leadId, status);
      toast.success(`Marked ${humanise(status).toLowerCase()}`);
      track("lead_status_changed", { lead_id: leadId, to_status: status.toLowerCase() });
      changed();
    } catch (caught) {
      toastApiError(caught, "Could not update that enquiry");
    }
  }

  async function exportCsv() {
    setExporting(true);
    try {
      const file = await leadApi.exportCsv();
      saveBlob(
        file.blob,
        filenameFromContentDisposition(file.contentDisposition, leadExportFilename()),
      );
      track("leads_exported", {});
    } catch (caught) {
      toastApiError(caught, "Could not export your enquiries");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Enquiries</h1>
          <p className="text-sm text-muted-foreground">
            {propertyId && view === "all"
              ? "Enquiries for one listing."
              : "Everyone who has asked about your listings."}
          </p>
          {propertyId && (
            <Button asChild variant="link" size="sm" className="mt-1 h-auto p-0">
              <Link href="/dashboard/leads">Show all enquiries</Link>
            </Button>
          )}
        </div>
        {/* A button, not a link: the export needs the bearer token, which a
            plain href cannot carry. */}
        <Button variant="outline" size="sm" disabled={exporting} onClick={() => void exportCsv()}>
          <Download className="size-4" />
          {exporting ? "Exporting…" : "Export CSV"}
        </Button>
      </div>

      <LeadStatsCard version={version} scoped={Boolean(propertyId) && view === "all"} />

      <FilterTabs
        label="Show enquiries"
        options={VIEWS}
        value={view}
        onChange={switchView}
        className="mb-4"
      />

      {error && (
        <Alert variant="destructive" className="mb-4">
          <AlertTitle>Could not load enquiries</AlertTitle>
          <AlertDescription>{error.userMessage}</AlertDescription>
        </Alert>
      )}

      {loading && !data ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }, (_, index) => (
            <Skeleton key={index} className="h-32 w-full" />
          ))}
        </div>
      ) : data && data.content.length > 0 ? (
        <>
          <div className="space-y-3">
            {data.content.map((lead) => (
              <LeadCard key={lead.id} lead={lead} onStatus={updateStatus} onChanged={changed} />
            ))}
          </div>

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
          <p className="font-medium">
            {view === "all"
              ? "No enquiries yet"
              : view === "due"
                ? "Nothing due"
                : "No follow-ups set"}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {view === "all"
              ? "Enquiries land here as soon as someone contacts you about a live listing."
              : "Set a follow-up on an enquiry and it shows up here, with a reminder when it is due."}
          </p>
        </div>
      )}
    </div>
  );
}

function LeadCard({
  lead,
  onStatus,
  onChanged,
}: {
  lead: LeadResponse;
  onStatus: (leadId: string, status: LeadStatus) => Promise<void>;
  onChanged: () => void;
}) {
  const [notesOpen, setNotesOpen] = useState(false);
  const whatsapp = whatsappLink(lead.phone);
  const sourceLabel = leadSourceLabel(lead.source);

  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{lead.name}</span>
              <LeadStatusBadge status={lead.status} />
              {sourceLabel && (
                <Badge variant="outline" className="font-normal">
                  {sourceLabel}
                </Badge>
              )}
              <span className="text-xs text-muted-foreground">
                {formatRelative(lead.createdAt)}
              </span>
            </div>
            {/* The owner's view of the listing, which opens whatever its status —
                the public page 404s once a listing is sold or expired. */}
            <Link
              href={`/dashboard/listings/${lead.propertyId}`}
              className="line-clamp-1 text-sm text-muted-foreground underline-offset-4 hover:underline"
            >
              {lead.propertyTitle}
            </Link>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <FollowUpPopover lead={lead} onChanged={onChanged} />
            <Select
              value={lead.status}
              onValueChange={(value) => void onStatus(lead.id, value as LeadStatus)}
            >
              <SelectTrigger
                size="sm"
                className="w-[140px]"
                aria-label={`Status of the enquiry from ${lead.name}`}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {/* Only the moves the lead service allows from here. */}
                {leadStatusOptions(lead.status).map((status) => (
                  <SelectItem key={status} value={status}>
                    {humanise(status)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {lead.message && <p className="rounded-md bg-muted/50 p-3 text-sm">{lead.message}</p>}

        <div className="flex flex-wrap items-center gap-4 text-sm">
          {lead.email && (
            <OpenLinkButton
              action="email"
              url={`mailto:${lead.email}`}
              variant="link"
              className="h-auto gap-1.5 p-0 font-normal text-muted-foreground"
            >
              <Mail className="size-3.5" />
              {lead.email}
            </OpenLinkButton>
          )}
          <OpenLinkButton
            action="call"
            url={`tel:${dialPhone(lead.phone)}`}
            variant="link"
            className="h-auto gap-1.5 p-0 font-normal text-muted-foreground"
          >
            <Phone className="size-3.5" />
            {displayPhone(lead.phone)}
          </OpenLinkButton>
          {whatsapp && (
            <OpenLinkButton
              action="whatsapp"
              url={whatsapp}
              variant="link"
              className="h-auto gap-1.5 p-0 font-normal text-muted-foreground"
            >
              <MessageCircle className="size-3.5" />
              WhatsApp
            </OpenLinkButton>
          )}
          <span className="text-xs text-muted-foreground">
            {lead.firstRespondedAt
              ? `First replied ${formatDateTime(lead.firstRespondedAt)}`
              : "Not replied to yet"}
          </span>
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto"
            onClick={() => setNotesOpen((open) => !open)}
            aria-expanded={notesOpen}
          >
            <MessageSquare className="size-4" />
            {notesOpen ? "Hide notes" : "Notes"}
          </Button>
        </div>

        {notesOpen && <LeadNotes leadId={lead.id} onAdded={onChanged} />}
      </CardContent>
    </Card>
  );
}
