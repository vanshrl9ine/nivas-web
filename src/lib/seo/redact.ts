/**
 * Seller free text (title, description) is shown on public pages, so it is
 * scrubbed of anything that looks like contact details before it reaches the
 * HTML or the RSC payload (DEC-01: the number is only for verified reveals).
 * The API's publish checks (BE1-18) refuse such text; this is the last line.
 */

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
// Ten or more digits with at most two separators (space, dot, dash, brackets)
// between digits, optionally with +91 / 0 in front: Indian mobiles and landlines.
const PHONE = /(?:\+?91[\s.-]*)?(?:\(?\d\)?[\s.()-]{0,2}){9,}\d/g;

export const REDACTED = "[contact hidden]";

export function redactContactDetails(text: string): string {
  return text.replace(EMAIL, REDACTED).replace(PHONE, (match) => {
    const digits = match.replace(/\D/g, "");
    return digits.length >= 10 ? REDACTED : match;
  });
}
