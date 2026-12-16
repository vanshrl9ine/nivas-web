/**
 * Seller free text (title, description, captions, address line, names) is
 * shown on public pages, so it is scrubbed of anything that looks like contact
 * details before it reaches the HTML or the RSC payload (DEC-01: the number is
 * only for verified reveals). The API's publish checks (BE1-18) are the real
 * control; this is the last line, so it errs towards hiding.
 *
 * Wave-2 gate W2-GATE-3: the text is normalised first (NFKC, so fullwidth
 * digits become ASCII; format characters such as zero-width spaces removed;
 * Indic and Arabic digits mapped to ASCII), then
 * - a phone is 10 or more digits across digit groups whose gaps are at most 4
 *   characters that are not letters, digits or currency signs ("98765 - 43210",
 *   "98765 / 43210", "98765_43210", "98765 , 43210", "+91 (987) 654-3210");
 * - an email is `a@b.c` with optional spaces around "@" and ".", the bracketed
 *   "(at)"/"[at]" and "(dot)"/"[dot]" forms, or " at " … " dot " before a
 *   common domain ending.
 */

export const REDACTED = "[contact hidden]";

/** Zero code points of decimal digit sets NFKC leaves alone (Arabic, Indic and nearby scripts). */
const DIGIT_ZEROS = [
  0x0660, 0x06f0, 0x07c0, 0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66, 0x0be6, 0x0c66, 0x0ce6, 0x0d66, 0x0de6, 0x0e50,
  0x0ed0, 0x0f20, 0x1040, 0x1090, 0x17e0, 0x1810,
];

function asciiDigit(char: string): string {
  const code = char.codePointAt(0)!;
  const zero = DIGIT_ZEROS.find((start) => code >= start && code <= start + 9);
  return zero === undefined ? char : String(code - zero);
}

/** The text as the patterns see it: compatibility forms folded, invisible characters gone, digits ASCII. */
export function normaliseForContactCheck(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/\p{Cf}/gu, "")
    .replace(/(?![0-9])\p{Nd}/gu, asciiDigit);
}

/** Up to 4 characters that are not letters, digits or currency signs (" -- "; "₹" ends a number). */
const GAP = String.raw`[^\p{L}\p{N}\p{Sc}]{1,4}`;
const PHONE = new RegExp(String.raw`\+?\d+(?:${GAP}\d+)*`, "gu");

const AT = String.raw`(?:\s*@\s*|\s*[\[(]\s*at\s*[\])]\s*)`;
const DOT = String.raw`(?:\s*\.\s*|\s*[\[(]\s*dot\s*[\])]\s*)`;
const WORD_AT = String.raw`(?:${AT}|\s+at\s+)`;
const WORD_DOT = String.raw`(?:${DOT}|\s+dot\s+)`;
const DOMAIN_END = "(?:com|in|net|org|co|io|me|info|biz|edu|gov)";
const LOCAL = String.raw`[\p{L}\p{N}._%+-]+`;
const LABEL = String.raw`[\p{L}\p{N}-]+`;
// a@b.c (spaces allowed around "@" and "."), or the bracketed (at)/[at] and (dot)/[dot].
const EMAIL = new RegExp(String.raw`${LOCAL}${AT}${LABEL}(?:${DOT}${LABEL})*${DOT}\p{L}{2,}(?![\p{L}\p{N}])`, "giu");
// "priya at gmail dot com": the plain words only with a known domain ending.
const WORD_EMAIL = new RegExp(
  String.raw`${LOCAL}${WORD_AT}${LABEL}(?:${WORD_DOT}${LABEL})*?${WORD_DOT}${DOMAIN_END}(?![\p{L}\p{N}])`,
  "giu",
);

export function redactContactDetails(text: string): string {
  return normaliseForContactCheck(text)
    .replace(EMAIL, REDACTED)
    .replace(WORD_EMAIL, REDACTED)
    .replace(PHONE, (match) => (match.replace(/\D/g, "").length >= 10 ? REDACTED : match));
}

/** True when the text carries something `redactContactDetails` would hide. */
export function hasContactDetails(text: string): boolean {
  return redactContactDetails(text) !== normaliseForContactCheck(text);
}
