/**
 * Seller free text (title, description, captions, address line, names) is
 * shown on public pages, so it is scrubbed of anything that looks like contact
 * details before it reaches the HTML or the RSC payload (DEC-01: the number is
 * only for verified reveals). The API's publish checks (BE1-18) are the real
 * control; this is the last line.
 *
 * The phone rules are the server's (`ContactDetails.hasMobile` in
 * nivas-commons, DEC-99a b, B1-W3-2/3), so a page hides exactly what the
 * publish check refuses; the cases in `ContactDetailsTest` are ported to
 * `redact.test.ts`. The text is normalised first (NFKC; format characters such
 * as zero-width spaces removed; every Unicode decimal digit to ASCII), digits
 * spelled in English words count ("nine eight double seven"), and then
 * - digit groups split by up to 4 characters that are neither letters, digits
 *   nor currency signs form a run; an amount grouped the Indian (45,00,000) or
 *   international (4,500,000) way ends a run unless it follows another digit
 *   group, and so does a currency sign;
 * - a run holds a phone when neighbouring groups join to an Indian mobile
 *   (`(0|91)?[6-9]` + 9 digits), except a range of round hundreds, a join
 *   started by a 6-digit PIN or a year 1900-2099, and groups of 3-5 digits
 *   each unless they join across 1-character separators to exactly 10 digits
 *   (or are a 5+5 split); brackets and whitespace around a group do not widen
 *   a separator, so "(987) 654-3210", "987 - 654 - 3210" and "987  654  3210"
 *   join (DEC-106 a; DEC-99a b as amended by DEC-115 b); but three groups laid
 *   out 3-3-4 or 4-3-3 that end the run and are followed directly by an area
 *   unit ("650, 850, 1100 sqft") are a list of sizes (DEC-115 i);
 * - a landline is 0, a 2-4 digit area code and a 6-8 digit number, 10 or 11
 *   digits, as one group or with the 0 and area code first and tight
 *   separators ("080 4123 4567", DEC-106 b). Known gap shared with the
 *   server: a 6+4 split ("987654 3210", DEC-99a, DEC-106 c).
 * - an email is `a@b.c` with optional spaces around "@" and ".", "at" and
 *   "dot" in any of the brackets ( ) [ ] { } < > ("{at}", "<dot>"), or
 *   " at " … " dot " before a
 *   common domain ending;
 * - links, bare domains ("mybroker.in", "wa.me/…") and "WhatsApp me" style
 *   invitations are hidden as the server refuses them.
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

const NUMBER_WORDS: Record<string, string> = {
  zero: "0", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9",
};
const WORD_DIGIT = /\b(?:(double|triple)\s+)?(zero|one|two|three|four|five|six|seven|eight|nine)\b/gi;
/** A real Indian or international grouping, not a fragment of a longer number. */
const AMOUNT =
  /(?<![0-9][^\p{L}\p{N}\p{Sc}]{0,4})(?<![0-9A-Za-z])(?:[0-9]{1,3}(?:,[0-9]{2})*,[0-9]{3}|[0-9]{1,3}(?:,[0-9]{3})+)(?![0-9]|,[0-9])/gu;
/** Digit groups joined by gaps of up to 4 characters that are not letters, digits or currency signs. */
const DIGIT_RUN = /[0-9]+(?:[^\p{L}\p{N}\p{Sc}]{1,4}[0-9]+)*/gu;
const PIN_CODE = /^[1-9][0-9]{5}$/;
const YEAR = /^(?:19|20)[0-9]{2}$/;
const MOBILE = /^(?:0|91)?[6-9][0-9]{9}$/;

/**
 * `text` with spelled digits written as digits, and for each character of the
 * result the span of `text` it came from, so a match can be hidden in place.
 */
function spellDigits(text: string): { spelled: string; from: number[]; to: number[] } {
  let spelled = "";
  const from: number[] = [];
  const to: number[] = [];
  let last = 0;
  const keep = (end: number) => {
    for (let i = last; i < end; i += 1) {
      spelled += text[i];
      from.push(i);
      to.push(i + 1);
    }
  };
  for (const match of text.matchAll(WORD_DIGIT)) {
    const start = match.index;
    keep(start);
    const times = match[1] ? (match[1].toLowerCase() === "double" ? 2 : 3) : 1;
    for (const digit of NUMBER_WORDS[match[2].toLowerCase()].repeat(times)) {
      spelled += digit;
      from.push(start);
      to.push(start + match[0].length);
    }
    last = start + match[0].length;
  }
  keep(text.length);
  return { spelled, from, to };
}

/** 0, a 2-4 digit area code and a 6-8 digit number, 10 or 11 digits in all (DEC-106 b). */
const LANDLINE = /^0[1-9][0-9]{8,9}$/;
/**
 * Brackets around a group (DEC-106 a) and whitespace (RC-BE-CORRECTNESS-1, DEC-99a b
 * amended) do not count towards a separator's width: " - ", two spaces and ", " are tight.
 */
const NOT_SEPARATOR_WIDTH = /[()[\]\s]/g;

/** A landline: one group, or the 0 and area code first (3-5 digits), 6-8 digits after, tight separators. */
function isLandline(first: string, joined: string, single: boolean, tightSeparators: boolean): boolean {
  if (!LANDLINE.test(joined)) return false;
  if (single) return true;
  const number = joined.length - first.length;
  return tightSeparators && first.length >= 3 && first.length <= 5 && number >= 6 && number <= 8;
}

/**
 * Whether some neighbouring groups join to a mobile or a landline;
 * `separators[i]` sits between `groups[i]` and `groups[i + 1]`.
 */
/**
 * An area unit right after a digit run (DEC-115 i), on the lower-cased text that follows it: only whitespace and
 * one "." or "," may come between. Same pattern as ContactDetails.AREA_UNIT_AFTER.
 */
const AREA_UNIT_AFTER =
  /^\s*[.,]?\s*(?:sq\.?\s*ft|sqft|sft|sq\.?\s*m|sqm|sq\.?\s*yds?|sq\.?\s*yards?|square\s+feet|square\s+met(?:re|er)s?|acres?|cents|guntha|gaj)\b/;

/** Three groups laid out 3-3-4 or 4-3-3, the mobile layouts a list of sizes shares (DEC-115 i). */
function isSizeList(join: string[]): boolean {
  if (join.length !== 3) return false;
  const [a, b, c] = join.map((group) => group.length);
  return (a === 3 && b === 3 && c === 4) || (a === 4 && b === 3 && c === 3);
}

function groupsSpellMobile(groups: string[], separators: string[], unitAfter: boolean): boolean {
  for (let start = 0; start < groups.length; start += 1) {
    const first = groups[start];
    const opensJoin = !PIN_CODE.test(first) && !YEAR.test(first);
    let joined = "";
    let allRound = true;
    let allAreaLike = true;
    let tightSeparators = true;
    for (let end = start; end < groups.length && joined.length <= 13; end += 1) {
      if (end > start && !opensJoin) break;
      const group = groups[end];
      joined += group;
      allRound &&= group.length >= 3 && group.endsWith("00");
      allAreaLike &&= group.length >= 3 && group.length <= 5;
      if (end > start) tightSeparators &&= separators[end - 1].replace(NOT_SEPARATOR_WIDTH, "").length <= 1;
      const mobile = joined.length >= 10 && joined.length <= 12 && MOBILE.test(joined);
      const landline = isLandline(first, joined, end === start, tightSeparators);
      if (!mobile && !landline) continue;
      if (end === start) return true;
      if (allRound) continue; // a range of round amounts
      // "650, 850, 1100 sqft": a list of sizes (DEC-115 i).
      if (!landline && unitAfter && end === groups.length - 1 && isSizeList(groups.slice(start, end + 1))) continue;
      if (landline) return true;
      const fiveAndFive = end === start + 1 && first.length === 5 && group.length === 5;
      const areaList = allAreaLike && !(tightSeparators && joined.length === 10);
      if (fiveAndFive || !areaList) return true;
    }
  }
  return false;
}

/** Spans of `text` (start, end) that hold a phone number. */
function phoneSpans(text: string): [number, number][] {
  const { spelled, from, to } = spellDigits(text);
  // An amount ends any run; masking it in place keeps positions.
  const unamounted = spelled.replace(AMOUNT, (amount) => "¤".repeat(amount.length));
  const spans: [number, number][] = [];
  for (const run of unamounted.matchAll(DIGIT_RUN)) {
    const groups = run[0].match(/[0-9]+/g) ?? [];
    const separators = run[0].split(/[0-9]+/).slice(1, -1);
    const unitAfter = AREA_UNIT_AFTER.test(unamounted.slice(run.index + run[0].length).toLowerCase());
    if (!groupsSpellMobile(groups, separators, unitAfter)) continue;
    let start = from[run.index];
    if (text[start - 1] === "+") start -= 1;
    spans.push([start, to[run.index + run[0].length - 1]]);
  }
  return spans;
}

/** True when the text holds a mobile or landline number by the server's rules (no emails). */
export function hasPhoneNumber(text: string): boolean {
  return phoneSpans(normaliseForContactCheck(text)).length > 0;
}

// "at" and "dot" in the server's bracket set: (at) [at] {at} <at> (RC-WEB-CORRECTNESS-1).
const AT = String.raw`(?:\s*@\s*|\s*[\[({<]\s*at\s*[\])}>]\s*)`;
const DOT = String.raw`(?:\s*\.\s*|\s*[\[({<]\s*dot\s*[\])}>]\s*)`;
const WORD_AT = String.raw`(?:${AT}|\s+at\s+)`;
const WORD_DOT = String.raw`(?:${DOT}|\s+dot\s+)`;
const DOMAIN_END = "(?:com|in|net|org|co|io|me|info|biz|edu|gov)";
const LOCAL = String.raw`[\p{L}\p{N}._%+-]+`;
const LABEL = String.raw`[\p{L}\p{N}-]+`;
// a@b.c (spaces allowed around "@" and "."), or a bracketed at/dot: (at) [at] {at} <at>.
const EMAIL = new RegExp(String.raw`${LOCAL}${AT}${LABEL}(?:${DOT}${LABEL})*${DOT}\p{L}{2,}(?![\p{L}\p{N}])`, "giu");
// "priya at gmail dot com": the plain words only with a known domain ending.
const WORD_EMAIL = new RegExp(
  String.raw`${LOCAL}${WORD_AT}${LABEL}(?:${WORD_DOT}${LABEL})*?${WORD_DOT}${DOMAIN_END}(?![\p{L}\p{N}])`,
  "giu",
);

// Links, bare domains and "WhatsApp me" invitations, as the server finds them (ContactDetails LINK and MESSAGING).
const LINK = /\b(?:https?:\/\/|www\.)[^\s]*/gi;
// Case-sensitive top-level domain, so "Koramangala.In the evening" is a sentence, not a link.
const BARE_DOMAIN =
  /\b[A-Za-z0-9-]{2,}\.(?:com|net|org|io|me|app|ly|link|info|biz|co\.in|in)(?=$|[\s/,;:!?)\]]|\.(?:\s|$))(?:\/[^\s]*)?/g;
const MESSAGING =
  /\bwhats\s*app\s*(?:me|us|on|at|no\b|num|number|[:+0-9])|\b(?:on|via|over|at)\s+whats\s*app\b|\b(?:telegram|signal)\s+(?:me|us)\b/gi;

export function redactContactDetails(text: string): string {
  const withoutEmails = normaliseForContactCheck(text)
    .replace(EMAIL, REDACTED)
    .replace(WORD_EMAIL, REDACTED)
    .replace(LINK, REDACTED)
    .replace(BARE_DOMAIN, REDACTED)
    .replace(MESSAGING, REDACTED);
  let out = "";
  let last = 0;
  for (const [start, end] of phoneSpans(withoutEmails)) {
    if (start < last) continue;
    out += withoutEmails.slice(last, start) + REDACTED;
    last = end;
  }
  return out + withoutEmails.slice(last);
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
