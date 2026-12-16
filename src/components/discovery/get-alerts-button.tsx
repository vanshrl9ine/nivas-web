"use client";

import { Bell, Check } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { savedSearchApi } from "@/lib/api/endpoints";
import type { AlertFrequency, SearchCriteria } from "@/lib/api/types";
import { track } from "@/lib/analytics";
import type { SavedSearchSource } from "@/lib/analytics/events";
import { useAuth } from "@/lib/auth-context";

import { alertCriteria, filterCount, parsePendingAlert, PENDING_ALERT_KEY, type PendingAlert } from "./alert-criteria";

/** Where the alert was created from (GA `saved_search_created.source`). */
export type AlertSource = "landing" | "locality_hub" | "city_hub" | "search" | "no_results" | "city_waitlist";

/**
 * "Get alerts for these homes" (F-18): saves a search for the criteria;
 * anonymous visitors sign in and come back with the alert created.
 *
 * Contract (backlog §1.4), consumed by fe2's `/search`.
 */
export interface GetAlertsButtonProps {
  criteria: SearchCriteria;
  source: AlertSource;
  /** The saved search's name, e.g. the page heading. Default "Saved search". */
  name?: string;
  /** Button text. Default "Get alerts". */
  label?: string;
  /** Default DAILY: one email a day at most. */
  frequency?: AlertFrequency;
  className?: string;
}

type State = "idle" | "saving" | "saved" | "error";

function readPending(path: string): PendingAlert | null {
  try {
    return parsePendingAlert(window.sessionStorage.getItem(PENDING_ALERT_KEY), path, Date.now());
  } catch {
    return null;
  }
}

export function GetAlertsButton({
  criteria,
  source,
  name = "Saved search",
  label = "Get alerts",
  frequency = "DAILY",
  className,
}: GetAlertsButtonProps) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const path = usePathname();
  const [state, setState] = useState<State>("idle");
  const resumed = useRef(false);

  const create = useCallback(
    async (body: { name: string; criteria: SearchCriteria; frequency: string; source: string }) => {
      setState("saving");
      try {
        await savedSearchApi.create({
          name: body.name,
          criteria: body.criteria,
          alertFrequency: body.frequency as AlertFrequency,
        });
        setState("saved");
        track("saved_search_created", {
          has_search_term: Boolean(body.criteria.q),
          filter_count: filterCount(body.criteria),
          frequency: body.frequency,
          // fe2 widens SavedSearchSource to every AlertSource at integration.
          source: body.source as SavedSearchSource,
        });
      } catch {
        setState("error");
      }
    },
    [],
  );

  // Back from sign-in on the page that asked: create the alert it asked for, once.
  useEffect(() => {
    if (loading || !user || resumed.current) return;
    const pending = readPending(path);
    if (!pending || pending.source !== source) return;
    resumed.current = true;
    window.sessionStorage.removeItem(PENDING_ALERT_KEY);
    // After this render, not inside it: the request and its states follow the effect.
    void Promise.resolve().then(() => create(pending));
  }, [loading, user, path, source, create]);

  const onClick = () => {
    const body = { name, criteria: alertCriteria(criteria), frequency, source };
    if (user) {
      void create(body);
      return;
    }
    const pending: PendingAlert = { ...body, path, at: Date.now() };
    try {
      window.sessionStorage.setItem(PENDING_ALERT_KEY, JSON.stringify(pending));
    } catch {
      // Storage refused: they sign in and press the button again.
    }
    router.push(`/login?next=${encodeURIComponent(path)}`);
  };

  if (state === "saved") {
    return (
      <p role="status" className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700">
        <Check className="size-4" aria-hidden />
        Alert saved
      </p>
    );
  }
  return (
    <span className="inline-flex flex-col gap-1">
      <Button variant="outline" size="sm" className={className} onClick={onClick} disabled={loading || state === "saving"}>
        <Bell className="size-4" aria-hidden />
        {state === "saving" ? "Saving…" : label}
      </Button>
      {state === "error" && (
        <span role="alert" className="text-xs text-destructive">
          The alert could not be saved. Please try again.
        </span>
      )}
    </span>
  );
}
