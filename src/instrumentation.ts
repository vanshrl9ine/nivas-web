/**
 * Runs once when a Next.js server starts (`next start`, `next dev`), before it
 * serves a request.
 *
 * Production refuses to start while the legal entity details or the mail
 * domain are missing or still a bracketed placeholder (DEC-112 a, OPS-9), or
 * counsel's approval does not cover the newest legal text (DEC-09): the
 * legal pages must never publish "[Registered company name]", a mailbox at the
 * wrong domain or an unapproved draft. The error names the variables, never
 * their values. `next build` is not checked: those pages read the values
 * per request, so a build needs none of them.
 *
 * First, a production build (NIVAS_ENV=production at `next build`, inlined as
 * NIVAS_BUILD_ENV) refuses to start unless NIVAS_ENV=production at `next start`
 * too: its pages are indexable, so the legal guard must be on
 * (RC-WEB-PRIVACY-SEO-2, OPS-10).
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const { refuseToStartOnBuildEnvMismatch, refuseToStartWithoutLegalConfig } =
    await import("@/lib/legal/startup");
  refuseToStartOnBuildEnvMismatch();
  refuseToStartWithoutLegalConfig();
}
