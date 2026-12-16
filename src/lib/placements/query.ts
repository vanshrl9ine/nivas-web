import type { PromotedParams } from "@/lib/api/types";
import { criteriaToSearchParams } from "@/lib/search-params";

/**
 * The serve API's query string: the page's own search criteria (same keys and
 * order as `/search`, so both see the same query, PL-2) plus `surfaces` and,
 * for the similar rail, `forListing`.
 */
export function promotedQuery(params: PromotedParams): string {
  const { surfaces, forListing, ...criteria } = params;
  const query = criteriaToSearchParams(criteria);
  query.set("surfaces", surfaces.join(","));
  if (forListing) query.set("forListing", forListing);
  return query.toString();
}
