import { analyticsConsentGranted } from "@/lib/analytics";

/**
 * GA's client id from the `_ga` cookie ("GA1.1.1234567890.1765000000" →
 * "1234567890.1765000000"), so the server can send its own events
 * (`purchase`, `listing_published`) under the same visitor. Null when the
 * cookie is missing or not GA's shape.
 */
export function gaClientIdFromCookie(cookie: string): string | null {
  const value = cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("_ga="))
    ?.slice("_ga=".length);
  const match = value ? /^GA\d+\.\d+\.(\d+\.\d+)$/.exec(decodeURIComponent(value)) : null;
  return match ? match[1] : null;
}

/**
 * `analytics: {gaClientId}` for `POST /checkout` and `POST /properties`
 * (DEC-89), only when the visitor accepted analytics cookies; otherwise
 * nothing, so no id leaves the browser without consent.
 */
export function analyticsAttribution(): { analytics?: { gaClientId: string } } {
  if (!analyticsConsentGranted() || typeof document === "undefined") return {};
  const gaClientId = gaClientIdFromCookie(document.cookie);
  return gaClientId ? { analytics: { gaClientId } } : {};
}
