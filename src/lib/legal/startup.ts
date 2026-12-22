import { legalApprovalProblem } from "./approval";
import { LegalConfigError, legalConfigProblems } from "./company";

type Env = Readonly<Record<string, string | undefined>>;

/**
 * The start-up check (`src/instrumentation.ts`): in production, logs one line
 * naming every missing or placeholder legal variable, and counsel's approval
 * while it does not cover every page, and stops the process with exit code 1,
 * so a deploy fails instead of serving placeholders or the DRAFT notice.
 */
export function refuseToStartWithoutLegalConfig(
  env: Env = process.env,
  exit: (code: number) => never = (code) => process.exit(code),
  log: (line: string) => void = (line) => console.error(line),
): void {
  if (!isProduction(env.NIVAS_ENV)) return;
  const problems = legalConfigProblems(env);
  const approval = legalApprovalProblem(env);
  if (approval) problems.push(approval);
  if (!problems.length) return;
  log(
    `[startup] Refusing to start: ${new LegalConfigError(problems).message}. Set them on the server (README, "Legal entity and mailboxes").`,
  );
  exit(1);
}

function isProduction(value: string | undefined): boolean {
  return (value ?? "").trim().toLowerCase() === "production";
}

/**
 * Why a build may not start with this run-time environment, or null
 * (RC-WEB-PRIVACY-SEO-2). Indexability (robots.txt, X-Robots-Tag) is fixed
 * when the site is built, from that build's NIVAS_ENV, which next.config.ts
 * inlines as NIVAS_BUILD_ENV; the legal guard reads NIVAS_ENV when the server
 * starts. A production build started without NIVAS_ENV=production would
 * serve indexable pages with the legal guard off, so it is refused. Says
 * "not production", never the value.
 */
export function buildEnvProblem(buildEnv: string | undefined, env: Env): string | null {
  if (!isProduction(buildEnv) || isProduction(env.NIVAS_ENV)) return null;
  return "this is a production build (NIVAS_ENV=production at next build) but NIVAS_ENV is not production at next start";
}

/** The start-up check for a build/run mismatch: one log line and exit code 1. */
export function refuseToStartOnBuildEnvMismatch(
  // Inlined at build by next.config.ts `env`; process.env only in tests.
  buildEnv: string | undefined = process.env.NIVAS_BUILD_ENV,
  env: Env = process.env,
  exit: (code: number) => never = (code) => process.exit(code),
  log: (line: string) => void = (line) => console.error(line),
): void {
  const problem = buildEnvProblem(buildEnv, env);
  if (!problem) return;
  log(
    `[startup] Refusing to start: ${problem}. Set NIVAS_ENV=production for both next build and next start (README, "Legal entity and mailboxes").`,
  );
  exit(1);
}
