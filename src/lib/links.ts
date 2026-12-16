/**
 * A same-site path, or null.
 *
 * For hrefs that come from outside the code — a `?next=` parameter, a
 * notification's link — so neither can send someone to another origin.
 * "//evil.example" is protocol-relative and "/\\evil.example" is treated as
 * such by browsers, so both are refused along with absolute URLs.
 */
export function safeInternalHref(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed.startsWith("/")) return null;
  if (trimmed.startsWith("//") || trimmed.startsWith("/\\")) return null;
  return trimmed;
}
