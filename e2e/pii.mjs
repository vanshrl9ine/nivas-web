// The personal-data patterns every qa2 check uses: the SEO suite's "no phone or
// email in public HTML, JSON-LD, OG tags, URLs or analytics" (QA2-C, test-strategy
// §2.5) and the mock API's own self-test over its public responses.
//
// Phone numbers are anchored so they cannot match inside an id: tech-design's
// `(\+91[\s-]?)?[6-9]\d{9}` matches "6173155289" inside the UUID
// "d2cd117b-5a30-4a57-ba76-6173155289b9" (wave-0 review S-1). A number must
// not touch a letter, digit or hyphen on either side (a "+91" or "91" prefix
// may precede it, as in test-strategy §2.1). Shared with qa1 (requests/qa2-to-qa1.md) so both lanes use one rule.
//
// Plain ES module with no dependencies: imported by the mock's node:test files
// and by the TypeScript specs alike.

const NOT_ID_BEFORE = "(?<![0-9A-Za-z-])";
const NOT_ID_AFTER = "(?![0-9A-Za-z])";

/** An Indian mobile number, bare or with +91 or 91, also written 5+5 ("98765 43210"). */
export const PHONE_SOURCE = `${NOT_ID_BEFORE}(?:\\+?91[\\s-]?)?[6-9]\\d{4}[\\s-]?\\d{5}${NOT_ID_AFTER}`;

/** An email address; file names such as "logo@2x.png" are not addresses. */
export const EMAIL_SOURCE =
  "(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\\.[A-Za-z0-9-]+)*\\.(?!(?:png|jpe?g|webp|avif|gif|svg|js|css|ico)\\b)[A-Za-z]{2,}(?![A-Za-z0-9-])";

export function phonePattern() {
  return new RegExp(PHONE_SOURCE, "g");
}

export function emailPattern() {
  return new RegExp(EMAIL_SOURCE, "g");
}

/**
 * Every phone number and email address in `text`.
 * `allowEmailDomains`: domains whose addresses are the company's own
 * (grievance officer, support), e.g. ["nivas.example"]; subdomains count too.
 *
 * @param {unknown} text
 * @param {{ allowEmailDomains?: string[] }} [options]
 * @returns {Array<{ kind: "phone" | "email"; value: string; index: number }>}
 */
export function findPersonalData(text, { allowEmailDomains = [] } = {}) {
  /** @type {Array<{ kind: "phone" | "email"; value: string; index: number }>} */
  const found = [];
  const source = String(text ?? "");
  for (const match of source.matchAll(phonePattern())) {
    found.push({ kind: "phone", value: match[0], index: match.index ?? 0 });
  }
  for (const match of source.matchAll(emailPattern())) {
    const domain = match[0].split("@")[1].toLowerCase();
    const allowed = allowEmailDomains.some((d) => domain === d.toLowerCase() || domain.endsWith(`.${d.toLowerCase()}`));
    if (!allowed) found.push({ kind: "email", value: match[0], index: match.index ?? 0 });
  }
  return found;
}

/**
 * A short excerpt around a finding, for failure messages.
 * @param {unknown} text
 * @param {number} index
 * @param {number} [radius]
 */
export function excerpt(text, index, radius = 40) {
  const source = String(text ?? "");
  return source.slice(Math.max(0, index - radius), index + radius).replace(/\s+/g, " ");
}
