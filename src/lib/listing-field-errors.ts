/**
 * The listing API's field errors, keyed the way the listing form keys its
 * state, so each message can sit under its own input.
 *
 * Field names already match the form (`price`, `floorNumber`, `latitude`),
 * except photos: `images[2].url` becomes `images.2`, and a listing-level
 * "needs at least one photo" stays `images`. The first message per field wins.
 */
export function groupFieldErrors(
  errors: readonly { field: string; message: string }[],
): Record<string, string> {
  const grouped: Record<string, string> = {};
  for (const { field, message } of errors) {
    const photo = /^images\[(\d+)\]/.exec(field);
    const key = photo ? `images.${photo[1]}` : field;
    grouped[key] ??= message;
  }
  return grouped;
}

/**
 * What to say in the toast. A publish refusal already reads as a sentence
 * ("It needs coordinates, at least one photo."); bean validation's generic
 * "Request validation failed" does not, so the inline messages do the talking.
 */
export function fieldErrorSummary(detail: string, fieldCount: number): string {
  if (detail && detail !== "Request validation failed") return detail;
  return fieldCount === 1 ? "One field needs fixing." : `${fieldCount} fields need fixing.`;
}
