/**
 * Where a seller came from when they opened the new-listing form (F-34,
 * `post_listing_start.source`). Links to the form carry it as `?source=`;
 * anything else in that parameter is ignored, so the event never carries
 * free text from a URL.
 */
export const POST_LISTING_SOURCES = ["post_property_page", "dashboard_zero", "header"] as const;

export type PostListingSource = (typeof POST_LISTING_SOURCES)[number];

export function postListingSource(search: string): PostListingSource | undefined {
  const value = new URLSearchParams(search).get("source");
  return POST_LISTING_SOURCES.find((source) => source === value);
}

/** The new-listing form, marked with where the link was. */
export function newListingHref(source: PostListingSource): string {
  return `/dashboard/listings/new?source=${source}`;
}
