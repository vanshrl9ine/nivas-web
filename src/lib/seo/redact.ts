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

/** An Indian mobile number, with or without a 0 or 91 prefix (DEC-82). */
const INDIAN_MOBILE = /^(?:0|91)?[6-9]\d{9}$/;

/**
 * True when digit groups that follow one another, joined across the
 * separators between them, spell an Indian mobile (10–13 digits). DEC-82 joins
 * the whole run across single separators; every contiguous stretch of groups
 * is checked here, so a stray digit in front ("RERA 1 98765 43210") or a double
 * space does not hide a number either.
 */
function spellsMobile(text: string): boolean {
  for (const segment of text.match(/[\d/\- ]+/g) ?? []) {
    const groups = segment.match(/\d+/g) ?? [];
    for (let from = 0; from < groups.length; from += 1) {
      let digits = "";
      for (let to = from; to < groups.length && digits.length < 13; to += 1) {
        digits += groups[to];
        if (digits.length >= 10 && digits.length <= 13 && INDIAN_MOBILE.test(digits)) return true;
      }
    }
  }
  return false;
}

/**
 * A RERA registration as it may be shown (W2-GATE-2, rule DEC-82), or null.
 * The field is seller free text, so it is shown only when it has the shape of
 * a registration: 5–40 characters of letters, digits, "/", "-" and spaces,
 * with at least one letter and one digit (DEC-82a), and no digits that spell an Indian mobile. So
 * Maharashtra's "P51800012345" and Karnataka's
 * "PRM/KA/RERA/1251/309/PR/171014/000287" show, while "98765/43210",
 * "RERA 98765 43210" and "+91 9876543210" do not. Checked after
 * `normaliseForContactCheck`, so full-width or Devanagari digits and
 * zero-width characters change nothing. listing-service validates `reraId`
 * with the same rule.
 */
export function publicReraId(value: string | null | undefined): string | null {
  if (!value) return null;
  const text = normaliseForContactCheck(value).trim();
  if (text.length < 5 || text.length > 40) return null;
  if (!/^[\p{L}\d/\- ]+$/u.test(text) || !/\p{L}/u.test(text) || !/\d/.test(text)) return null;
  if (spellsMobile(text)) return null;
  return text;
}
