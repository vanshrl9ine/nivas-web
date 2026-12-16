/** What an id that could move the request to another path becomes: a segment no resource has. */
export const NO_SUCH_SEGMENT = "-";

/**
 * One path parameter, safe to put between two slashes (review W1-FE2-2).
 *
 * Ids come from URLs, links and API answers; none of them may change which
 * endpoint is called. Everything is percent-encoded, so "/", "?" and "#"
 * stay inside the segment. "", "." and ".." (in any letter case or encoding)
 * become `NO_SUCH_SEGMENT`, because URL parsing collapses them even when
 * encoded. That request then fails as not found, as an unknown id would;
 * throwing here instead would escape loaders that expect a rejected promise.
 */
export function seg(value: string | number): string {
  const text = String(value);
  if (/^(?:\.|%2e){0,2}$/i.test(text)) return NO_SUCH_SEGMENT;
  return encodeURIComponent(text);
}
