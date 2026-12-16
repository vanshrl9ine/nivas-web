/**
 * List or map on /search (F-37). The choice lives in the URL as `view=map`
 * (list is the default, so it has no parameter), apart from the search
 * criteria: switching view neither runs a new search nor counts as one.
 */
export type SearchViewMode = "list" | "map";

export const VIEW_PARAM = "view";

/** The view a URL asks for; map only when maps are configured. */
export function searchViewMode(params: URLSearchParams, mapsOn: boolean): SearchViewMode {
  return mapsOn && params.get(VIEW_PARAM) === "map" ? "map" : "list";
}

/** A criteria query string with the view added (map) or left out (list). */
export function withSearchView(criteriaQuery: URLSearchParams, view: SearchViewMode): string {
  const next = new URLSearchParams(criteriaQuery);
  next.delete(VIEW_PARAM);
  if (view === "map") next.set(VIEW_PARAM, "map");
  const text = next.toString();
  return text ? `/search?${text}` : "/search";
}
