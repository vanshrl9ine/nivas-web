import type { Metadata } from "next";
import { connection } from "next/server";

import { ROBOTS_NOINDEX_FOLLOW } from "@/lib/seo/metadata";

import { SearchView } from "./search-view";

export const metadata: Metadata = {
  title: "Search homes",
  // Search results are not indexed, but the homes they link to are (tech-design §3.3).
  robots: ROBOTS_NOINDEX_FOLLOW,
};

/**
 * Rendered per request, never prerendered.
 *
 * The whole search lives in the query string. Next 16.2 records a prerendered
 * page in its client route cache under the bare pathname, but with the URL it
 * was first opened at as its canonical URL. Every later navigation to the same
 * pathname with a different query string then resolves to that first URL, so
 * after opening /search?listingType=RENT directly, no filter, sort or pager
 * could change the URL. Rendering at request time keys the route by its real
 * query string. See README, "The URL is the search".
 */
export default async function SearchPage() {
  await connection();
  return <SearchView />;
}
