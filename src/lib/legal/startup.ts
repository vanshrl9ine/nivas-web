import { assertLegalConfig, LegalConfigError } from "./company";

type Env = Readonly<Record<string, string | undefined>>;

/**
 * The start-up check (`src/instrumentation.ts`): in production, logs one line
 * naming every missing or placeholder legal variable and stops the process
 * with exit code 1, so a deploy fails instead of serving placeholders.
 */
export function refuseToStartWithoutLegalConfig(
  env: Env = process.env,
  exit: (code: number) => never = (code) => process.exit(code),
  log: (line: string) => void = (line) => console.error(line),
): void {
  try {
    assertLegalConfig(env);
  } catch (error) {
    if (!(error instanceof LegalConfigError)) throw error;
    log(
      `[startup] Refusing to start: ${error.message}. Set them on the server (README, "Legal entity and mailboxes").`,
    );
    exit(1);
  }
}
