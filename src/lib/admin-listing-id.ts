import { REF_PATTERN } from "@/lib/seo/urls";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** True for a listing UUID. */
export function isListingUuid(value: string | null | undefined): boolean {
  return typeof value === "string" && UUID.test(value);
}

/**
 * The admin listing page's `[id]` segment, if it is a listing UUID or a ref;
 * null for anything else (review W1-FE2-2). Next has already decoded the
 * segment once: decoding again is what let `..%2F…` through.
 */
export function adminListingKey(segment: string): string | null {
  const value = segment.trim();
  if (isListingUuid(value)) return value.toLowerCase();
  if (REF_PATTERN.test(value.toLowerCase())) return value.toLowerCase();
  return null;
}
