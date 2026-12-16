export const PASSWORD_MIN_LENGTH = 12;
/** BCrypt's limit, in bytes — the backend checks the UTF-8 length too. */
export const PASSWORD_MAX_BYTES = 72;

/**
 * Why a new password would be refused, or null if it would not.
 *
 * Checked before submitting so the common mistakes get a plain sentence rather
 * than a field-error round trip. The 72 is bytes, not characters: "₹" is three
 * bytes, so a password of 30 rupee signs is too long even though it is 30
 * characters, and `maxLength` on the input cannot catch that.
 */
export function passwordProblem(password: string): string | null {
  // String length in UTF-16 units, as Java's @Size counts it on the other end.
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
  }
  if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) {
    return `That is too long — at most ${PASSWORD_MAX_BYTES} bytes (fewer characters if you use symbols or non-Latin letters).`;
  }
  return null;
}
