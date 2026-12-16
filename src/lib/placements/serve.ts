import "server-only";

import type { PromotedParams } from "@/lib/api/types";
import type { PromotedServeResponse } from "@/lib/api/types-seo";
import { serverGet } from "@/lib/server/api";

import { emptyPromoted } from "./empty";
import { normalisePromoted } from "./normalise";
import { promotedQuery } from "./query";

/** The SSR budget for the serve call (tech-design §A4.5): promotion never holds up a page. */
export const SERVE_TIMEOUT_MS = 500;

/**
 * Promoted cards for a server-rendered page (§3.10): the page's own query,
 * fetched with the edge key through fe1's `serverGet`, `revalidate: 60`, tag
 * `promoted`, a 500 ms budget. Any failure, timeout, 4xx or malformed body is
 * an empty answer (fail open): the page renders without promotion.
 *
 * Browser code uses `searchApi.promoted` (2 s) and `normalisePromoted` instead.
 */
export async function getPromoted(params: PromotedParams): Promise<PromotedServeResponse> {
  const listingType = params.listingType ?? null;
  try {
    const result = await serverGet<unknown>(`/api/v1/search/promoted?${promotedQuery(params)}`, {
      revalidate: 60,
      tags: ["promoted"],
      timeoutMs: SERVE_TIMEOUT_MS,
    });
    return result.ok ? normalisePromoted(result.data, listingType) : emptyPromoted(listingType);
  } catch {
    return emptyPromoted(listingType);
  }
}
