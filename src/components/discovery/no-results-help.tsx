import Link from "next/link";

import type { SearchCriteria } from "@/lib/api/types";
import type { Relaxations } from "@/lib/api/types-seo";
import { formatNumber } from "@/lib/format";
import { searchPathFor } from "@/lib/seo/urls";

import { helpChips } from "./alert-criteria";
import { GetAlertsButton, type AlertSource } from "./get-alerts-button";

/**
 * Help for few or no results (F-18): chips that drop a filter, widen the
 * budget or move to a nearby locality, each with the count it leads to, and
 * a saved search. In `mode="landing"` the chips are `<a rel="nofollow">` links
 * to `/search` (noindex, disallowed); in `mode="search"` they are plain links
 * that change `/search` in place.
 *
 * Contract (backlog §1.4), consumed by fe2's `/search`.
 */
export interface NoResultsHelpProps {
  relaxations: Relaxations;
  criteria: SearchCriteria;
  mode: "landing" | "search";
  /** Name of the saved search, e.g. the page heading. */
  alertName?: string;
  /** GA source for the saved search. Default "no_results". */
  alertSource?: AlertSource;
  /** False where the page already has a "Get alerts" button. Default true. */
  showAlert?: boolean;
}

export function NoResultsHelp({
  relaxations,
  criteria,
  mode,
  alertName,
  alertSource = "no_results",
  showAlert = true,
}: NoResultsHelpProps) {
  const chips = helpChips(relaxations, criteria);
  if (chips.length === 0 && !showAlert) return null;
  return (
    <section aria-labelledby="no-results-help" className="space-y-3 rounded-lg border bg-muted/30 p-4">
      <h2 id="no-results-help" className="font-semibold">
        {relaxations.total === 0 ? "Nothing matches yet" : "Only a few homes match"}
      </h2>
      {chips.length > 0 && (
        <>
          <p className="text-sm text-muted-foreground">Try a wider search:</p>
          <ul className="flex flex-wrap gap-2">
            {chips.map((chip) => (
              <li key={chip.key}>
                <Link
                  href={searchPathFor(chip.criteria)}
                  rel={mode === "landing" ? "nofollow" : undefined}
                  className="inline-flex gap-1 rounded-full border bg-background px-3 py-1 text-sm hover:bg-accent"
                >
                  <span>{chip.label}</span>
                  <span className="text-muted-foreground">({formatNumber(chip.count)})</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      {showAlert && (
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <p className="text-sm text-muted-foreground">Or hear about new homes as soon as they are listed:</p>
          <GetAlertsButton criteria={criteria} source={alertSource} name={alertName} />
        </div>
      )}
    </section>
  );
}
