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

/**
 * A WhatsApp chat link for a phone number, or null. wa.me wants the full
 * international number as digits only; a bare 10-digit Indian mobile gets
 * the 91 country code.
 */
export function whatsappLink(phone: string | null | undefined): string | null {
  if (!phone) return null;
  let digits = phone.replace(/\D/g, "");
  if (digits.length === 10) digits = `91${digits}`;
  if (digits.length < 11 || digits.length > 15) return null;
  return `https://wa.me/${digits}`;
}
