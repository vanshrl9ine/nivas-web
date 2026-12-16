/**
 * The listing API's field errors, keyed the way the listing form keys its
 * state, so each message can sit under its own input.
 *
 * Field names already match the form (`price`, `floorNumber`, `latitude`),
 * except photos: `images[2].url` becomes `images.2`, and a listing-level
 * "needs at least one photo" stays `images`. The first message per field wins.
 */
export function groupFieldErrors(
  errors: readonly { field?: string | null; code?: string; message: string }[],
): Record<string, string> {
  const grouped: Record<string, string> = {};
  for (const { field, code, message } of errors) {
    const photo = /^images\[(\d+)\]/.exec(field ?? "");
    // An error about the listing as a whole sits above the buttons ("form").
    const key = photo ? `images.${photo[1]}` : field || FORM_LEVEL;
    grouped[key] ??= (code && LISTING_ERROR_COPY[code]) || message;
  }
  return grouped;
}

/** The key for an error that names no field. */
export const FORM_LEVEL = "form";

/**
 * Our words for the publish checks (F-26, F-30), so they read the same
 * whatever the server's message says. Other codes keep the server's message.
 */
export const LISTING_ERROR_COPY: Record<string, string> = {
  contact_details_in_text:
    "Contact details can't go in the description. Seekers reach you through Nivas.",
  duplicate_own_listing: "You already have this home live.",
  project_rera_required:
    "Homes under construction in this state need the project's RERA registration number.",
};

/** The publish checks that refused the listing, for `publish_check_blocked {check}`. */
export function blockedChecks(errors: readonly { code?: string }[]): string[] {
  const checks = errors
    .map((error) => error.code)
    .filter((code): code is string => Boolean(code && BLOCKING_CHECKS.has(code)));
  return [...new Set(checks)];
}

const BLOCKING_CHECKS = new Set([
  "contact_details_in_text",
  "duplicate_own_listing",
  "pincode_city_mismatch",
  "project_rera_required",
]);

/**
 * What to say in the toast. A publish refusal already reads as a sentence
 * ("It needs coordinates, at least one photo."); bean validation's generic
 * "Request validation failed" does not, so the inline messages do the talking.
 */
export function fieldErrorSummary(detail: string, fieldCount: number): string {
  if (detail && detail !== "Request validation failed") return detail;
  return fieldCount === 1 ? "One field needs fixing." : `${fieldCount} fields need fixing.`;
}
