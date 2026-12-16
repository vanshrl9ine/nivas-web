"use client";

import { useCallback, useState } from "react";
import { toast } from "sonner";

import { track } from "@/lib/analytics";
import { ApiError } from "@/lib/api/client";
import { propertyApi } from "@/lib/api/endpoints";
import type { PropertyDetailResponse, PropertyStatus } from "@/lib/api/types";
import { formatDate, humanise } from "@/lib/format";
import { describeRefreshRefusal } from "@/lib/listing-lifecycle";

function messageOf(caught: unknown, fallback: string): string {
  return caught instanceof ApiError ? caught.userMessage : fallback;
}

/**
 * The lifecycle calls a seller makes from the dashboard and the listing page,
 * with their toasts. Shared so both screens word success and failure the same.
 *
 * @param onChanged called after any successful change, with the updated
 *                  listing where the API returned one
 */
export function useListingActions(onChanged: (updated?: PropertyDetailResponse) => void) {
  const [busyId, setBusyId] = useState<string | null>(null);

  const run = useCallback(
    async (
      id: string,
      action: () => Promise<PropertyDetailResponse | void>,
      success: (updated?: PropertyDetailResponse) => string,
      failure: (caught: unknown) => string,
      report?: () => void,
    ) => {
      setBusyId(id);
      try {
        const updated = (await action()) ?? undefined;
        toast.success(success(updated));
        report?.();
        onChanged(updated);
        return true;
      } catch (caught) {
        // An expired session has been announced already; see toastApiError.
        if (!(caught instanceof ApiError && caught.isSessionExpired)) toast.error(failure(caught));
        return false;
      } finally {
        setBusyId(null);
      }
    },
    [onChanged],
  );

  const refresh = useCallback(
    (id: string) =>
      run(
        id,
        () => propertyApi.refresh(id),
        (updated) => `Refreshed — live until ${formatDate(updated?.expiresAt)}.`,
        // The 24-hour cooldown is the usual refusal; the API says how long to
        // wait (an older one gave a raw UTC instant, which is rewritten).
        (caught) =>
          caught instanceof ApiError
            ? describeRefreshRefusal(caught.userMessage)
            : "Could not refresh that listing",
        () => track("listing_refreshed", { listing_id: id }),
      ),
    [run],
  );

  const repost = useCallback(
    (id: string) =>
      run(
        id,
        () => propertyApi.repost(id),
        (updated) => `Reposted — live again until ${formatDate(updated?.expiresAt)}.`,
        // Reposting counts against the plan's live-listing limit, and the
        // refusal says so; it is shown as is.
        (caught) => messageOf(caught, "Could not repost that listing"),
        () => track("listing_status_changed", { listing_id: id, to_status: "reposted" }),
      ),
    [run],
  );

  const changeStatus = useCallback(
    (id: string, status: PropertyStatus, reason?: string | null) =>
      run(
        id,
        () => propertyApi.changeStatus(id, status, reason),
        () =>
          status === "ACTIVE"
            ? "Published — it will appear in search within a few seconds."
            : status === "PENDING_REVIEW"
              ? "Submitted for review."
              : `Moved to ${humanise(status).toLowerCase()}.`,
        // The backend rejects illegal transitions and refuses to publish an
        // incomplete listing or one over the plan's limit. All arrive here.
        (caught) => messageOf(caught, "Could not update that listing"),
        () => track("listing_status_changed", { listing_id: id, to_status: status.toLowerCase() }),
      ),
    [run],
  );

  return { busyId, refresh, repost, changeStatus };
}
