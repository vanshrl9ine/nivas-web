/**
 * Feature-flag parsing for client code. `src/lib/security/headers.ts` keeps
 * its own copy because next.config.ts loads it without the bundler and it
 * must import nothing; importing that module from the client also pulled the
 * payment checkout's default URL into every browser bundle (W2-QA2-FE2-5).
 * `flags.test.ts` keeps the two in step.
 */

/** True for the values a feature flag is switched on with: true, 1, on, yes. */
export function isFlagOn(value: string | undefined): boolean {
  return /^(true|1|on|yes)$/i.test((value ?? "").trim());
}
