"use client";

import type { SearchCriteria } from "@/lib/api/types";

/**
 * Map of search results (F-37): clusters or pins from `/search/map`, the
 * bounding box follows the map, an optional drawn polygon (≤ 20 vertices).
 * Renders nothing, and requests nothing, without NEXT_PUBLIC_MAP_TILES_URL.
 *
 * Contract (backlog §1.4), mounted by fe2 on `/search` (FE2-30). Stub
 * (FE1-00): renders nothing until FE1-21.
 */
export interface SearchMapProps {
  /** The search's criteria; the map adds `bbox`, `zoom` and `polygon` itself. */
  params: SearchCriteria;
}

export function SearchMap(props: SearchMapProps) {
  void props;
  return null;
}
