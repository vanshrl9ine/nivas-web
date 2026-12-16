import { apiFetch } from "./client";

/**
 * fe1's only browser calls (backlog §1.2): the view beacon and the "is this
 * mine" check for a listing page. Server pages never record views: the detail
 * read is side-effect free, so crawlers and cached pages count nothing and one
 * browser load counts once (BE1-05).
 */

/**
 * `POST /properties/{id}/views`: one view for this browser (X-Viewer-Id) and,
 * when signed in, the account (recently viewed). Failures are swallowed: a
 * missed view must never disturb the page.
 */
export async function recordListingView(listingId: string): Promise<boolean> {
  try {
    await apiFetch<void>(`/api/v1/properties/${encodeURIComponent(listingId)}/views`, {
      method: "POST",
      optionalAuth: true,
      keepalive: true,
    });
    return true;
  } catch {
    return false;
  }
}

/** `GET /properties/{id}/viewer`: whether the signed-in visitor owns the listing. */
export async function isOwnListing(listingId: string): Promise<boolean> {
  try {
    const result = await apiFetch<{ own: boolean }>(`/api/v1/properties/${encodeURIComponent(listingId)}/viewer`);
    return Boolean(result?.own);
  } catch {
    return false;
  }
}
