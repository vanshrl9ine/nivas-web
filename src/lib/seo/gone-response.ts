import type { GoneInfo } from "@/lib/api/types-seo";
import { renderGonePage } from "@/lib/errors/gone-page";

/** How long a 410 may be cached; the proxy's resolve cache keeps GONE for the same time. */
export const GONE_MAX_AGE_SECONDS = 300;

/**
 * The 410 the proxy answers for a once-published listing that is closed
 * (DEC-02, tech-design §2.5). The body is fe2's branded `renderGonePage(info)`;
 * the status and headers are fixed here: noindex, cacheable for 5 minutes.
 * FE1-02 calls this from `src/proxy.ts`.
 */
export function goneResponse(info: GoneInfo): Response {
  return new Response(renderGonePage(info), {
    status: 410,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "X-Robots-Tag": "noindex",
      "Cache-Control": `public, max-age=${GONE_MAX_AGE_SECONDS}`,
    },
  });
}
