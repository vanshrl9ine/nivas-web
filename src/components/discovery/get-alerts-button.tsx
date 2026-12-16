"use client";

import type { SearchCriteria } from "@/lib/api/types";

/** Where the alert was created from (GA `saved_search_created.source`). */
export type AlertSource = "landing" | "locality_hub" | "city_hub" | "search" | "no_results" | "city_waitlist";

/**
 * "Get alerts for these homes" (F-18): saves a search for the criteria;
 * anonymous visitors sign in and come back with the alert created.
 *
 * Contract (backlog §1.4), consumed by fe2's `/search`. Stub (FE1-00): renders
 * nothing until FE1-16.
 */
export interface GetAlertsButtonProps {
  criteria: SearchCriteria;
  source: AlertSource;
}

export function GetAlertsButton(props: GetAlertsButtonProps) {
  void props;
  return null;
}
