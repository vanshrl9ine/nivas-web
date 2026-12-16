/**
 * The last line of defence against personal data reaching GA.
 *
 * Call sites already send only ids, slugs, enums and counts (events.ts), but a
 * search box or a misplaced field can still carry a phone number or an email
 * address. Anything that looks like one is dropped here, before the hit leaves
 * the browser, whatever the event.
 */

/** Param names that only ever hold personal data or secrets. */
const PERSONAL_KEYS = new Set([
  "name",
  "full_name",
  "first_name",
  "last_name",
  "user_name",
  "message",
  "details",
  "otp",
  "otp_code",
  "whatsapp_url",
]);

/** Any of these as a word of the param name marks it personal or secret... */
const PERSONAL_WORDS = new Set(["phone", "mobile", "email", "address", "password", "token"]);

/** ...except these, which hold a flag or an enum, not the thing itself. */
const ALLOWED_KEYS = new Set(["phone_verified", "address_visibility"]);

const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;

/** Ten or more digits, allowing a separator or two between them: any phone format. */
const PHONE = /\d(?:[\s().-]{0,2}\d){9,}/;

/** An Indian mobile as a bare number, with or without the 91 prefix. */
function isPhoneNumber(value: number): boolean {
  if (!Number.isInteger(value)) return false;
  const digits = String(Math.abs(value));
  return /^(?:91)?[6-9]\d{9}$/.test(digits);
}

export function isPersonalKey(key: string): boolean {
  if (ALLOWED_KEYS.has(key)) return false;
  if (PERSONAL_KEYS.has(key)) return true;
  return key.split("_").some((word) => PERSONAL_WORDS.has(word));
}

/**
 * True when the value looks like an email address or a phone number.
 *
 * Opaque ids (`*_id` params: listing UUIDs, order ids, web-vitals metric ids)
 * are long digit runs by nature, so only the email check applies to them.
 */
export function looksPersonal(key: string, value: unknown): boolean {
  const isId = key.endsWith("_id");
  if (typeof value === "string") {
    if (EMAIL.test(value)) return true;
    return !isId && PHONE.test(value);
  }
  if (typeof value === "number") return !isId && isPhoneNumber(value);
  return false;
}
