import "server-only";

import type { PromotedParams, PromotedResponse } from "@/lib/api/types";

import { emptyPromoted } from "./empty";

/**
 * Promoted cards for a server-rendered page (§3.10): the page's own query,
 * fetched with the edge key through `serverGet`, `revalidate: 60`, tag
 * `promoted`, a 500 ms budget, and empty on any failure (fail open). Browser
 * code uses `searchApi.promoted` instead.
 *
 * Wave-0 stub with the final signature: always empty until FE2-05.
 */
export async function getPromoted(params: PromotedParams): Promise<PromotedResponse> {
  return emptyPromoted(params.listingType ?? null);
}
