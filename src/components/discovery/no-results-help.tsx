import type { SearchCriteria } from "@/lib/api/types";
import type { Relaxations } from "@/lib/api/types-seo";

/**
 * Help for few or no results (F-18): relaxation chips with counts, nearby
 * localities, "Widen budget to ₹X" and save search. In `mode="landing"` the
 * chips are `<a rel="nofollow">` links to `/search`; in `mode="search"` they
 * change the search in place.
 *
 * Contract (backlog §1.4), consumed by fe2's `/search`. Stub (FE1-00): renders
 * nothing until FE1-16.
 */
export interface NoResultsHelpProps {
  relaxations: Relaxations;
  criteria: SearchCriteria;
  mode: "landing" | "search";
}

export function NoResultsHelp(props: NoResultsHelpProps) {
  void props;
  return null;
}
