/** Parsing base for `safeInternalHref`: a host nothing can resolve to. */
const PARSE_ORIGIN = "https://nivas.invalid";

/**
 * A same-site path, or null.
 *
 * For hrefs that come from outside the code — a `?next=` parameter, a
 * notification's link — so neither can send someone to another origin.
 * "//evil.example" is protocol-relative and "/\\evil.example" is treated as
 * such by browsers; URL parsing also drops tabs and newlines, so
 * "/\t/evil.example" becomes "//evil.example" (review W1-FE2-3). So: any
 * control character or backslash is refused, the value must start with a
 * single "/", and it is parsed against a fixed origin that the result must
 * keep. What comes back is the parsed path, query and hash, never the input.
 */
export function safeInternalHref(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (/[\u0000-\u001f\u007f\\]/.test(trimmed)) return null;
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return null;
  let url: URL;
  try {
    url = new URL(trimmed, PARSE_ORIGIN);
  } catch {
    return null;
  }
  if (url.origin !== PARSE_ORIGIN || url.pathname.startsWith("//")) return null;
  return `${url.pathname}${url.search}${url.hash}`;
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
