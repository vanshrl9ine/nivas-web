"use client";

import dynamic from "next/dynamic";

import type { SearchCriteria } from "@/lib/api/types";

import { mapTilesUrl } from "@/lib/map-tiles";

/**
 * Map of search results (F-37): clusters or pins from `/search/map`, the
 * bounding box follows the map, an optional drawn polygon (≤ 20 vertices).
 * Renders nothing, and requests nothing, without NEXT_PUBLIC_MAP_TILES_URL.
 *
 * Contract (backlog §1.4), mounted on `/search` (FE2-30).
 */
export interface SearchMapProps {
  /** The search's criteria; the map adds `bbox`, `zoom` and `polygon` itself. */
  params: SearchCriteria;
}

// Leaflet touches `window` and brings its own CSS: loaded in the browser, on demand.
const SearchMapCanvas = dynamic(() => import("./search-map-canvas"), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-muted" aria-hidden />,
});

export function SearchMap({ params }: SearchMapProps) {
  const tilesUrl = mapTilesUrl();
  if (!tilesUrl) return null;
  return <SearchMapCanvas params={params} tilesUrl={tilesUrl} />;
}
