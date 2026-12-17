import { NextResponse, type NextRequest } from "next/server";

import { goneResponse } from "@/lib/seo/gone-response";
import { listingNotFoundResponse } from "@/lib/seo/not-found-response";
import { decide } from "@/lib/seo/normalise";
import { resolveCitySlugs, resolvePlace } from "@/lib/seo/place-resolve";
import { resolveListing } from "@/lib/seo/resolve-cache";
import { ensureRequestId, REQUEST_ID_HEADER } from "@/lib/server/upstream";

/**
 * One-hop URL normalisation, listing, place and landing redirects, the 410
 * for closed listings, the 404 for hidden ones, and the site's 404 page for
 * unknown listings, places and landings
 * (tech-design §2.4, §2.5; rules in `src/lib/seo/normalise.ts`).
 *
 * It runs on every page path, because trailing slashes are handled here for the
 * whole site (`skipTrailingSlashRedirect` in next.config.ts) so that case and
 * slash are fixed in a single 301. It also gives every request an
 * `x-request-id` that server pages forward to the API.
 *
 * Never throws: on any error the request goes on to the page.
 */
export async function proxy(request: NextRequest) {
  const requestId = ensureRequestId(request.headers);
  const forwardedHeaders = () => {
    const headers = new Headers(request.headers);
    headers.set(REQUEST_ID_HEADER, requestId);
    return headers;
  };
  const forward = () => NextResponse.next({ request: { headers: forwardedHeaders() } });

  try {
    const decision = await decide(
      { method: request.method, pathname: request.nextUrl.pathname, search: request.nextUrl.search },
      (key, options) => resolveListing(key, { requestId, fresh: options?.fresh }),
      (key) => resolvePlace(key, { requestId }),
      () => resolveCitySlugs({ requestId }),
    );
    switch (decision.kind) {
      case "redirect": {
        // Same origin as the request; only the path changes. `decision.pathname`
        // always starts with exactly one "/", so it can't redirect off-site. (A
        // plain URL: NextURL would put the trailing slash back.)
        const url = new URL(`${decision.pathname}${decision.search}`, request.nextUrl.origin);
        return NextResponse.redirect(url, decision.status);
      }
      case "gone":
        return goneResponse(decision.info);
      case "not-found":
        return listingNotFoundResponse();
      case "not-found-page":
        // The app's own 404 page, server-rendered with the layout and its
        // noindex (PM-SEEKER-05); the site's headers apply as on any 404.
        return NextResponse.rewrite(new URL(NOT_FOUND_PAGE_PATH, request.nextUrl.origin), {
          request: { headers: forwardedHeaders() },
        });
      default:
        return forward();
    }
  } catch (error) {
    console.warn(
      `[proxy] request=${requestId} failed: ${error instanceof Error ? error.name : "error"}; passing through`,
    );
    return forward();
  }
}

/**
 * A path no route matches, so a rewrite to it renders the app's not-found page
 * with a 404. Never linked; the proxy itself passes it straight through.
 */
const NOT_FOUND_PAGE_PATH = "/_nivas/not-found";

export const config = {
  // Every path except Next's own assets.
  matcher: ["/((?!_next/).*)"],
};
