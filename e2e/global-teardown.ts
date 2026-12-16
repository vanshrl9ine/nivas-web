import { request } from "@playwright/test";

import { Api } from "./fixtures/api";
import { clearCleanup, readCleanup, runId } from "./fixtures/run";

/**
 * Replays the cleanup steps the tests registered (fixtures/run.ts), newest
 * first. Anything left behind fails the run with the list of what remains
 * (test-strategy §3.1 rule 3).
 */
export default async function globalTeardown(): Promise<void> {
  const id = runId();
  const steps = readCleanup(id).reverse();
  if (!steps.length) return;

  const context = await request.newContext();
  const api = new Api(context);
  const left: string[] = [];
  try {
    for (const step of steps) {
      try {
        let bearer: string | undefined;
        if (step.login) {
          // An account that can no longer sign in was already removed (the test deleted it itself).
          const res = await api.fetch("POST", "/auth/login", { data: step.login });
          if (res.status() === 401) continue;
          bearer = ((await res.json()) as { accessToken: string }).accessToken;
        }
        const res = await api.fetch(step.method, step.path, { as: step.as, bearer, data: step.body });
        const ok = step.okStatuses ? step.okStatuses.includes(res.status()) : res.ok() || res.status() === 404;
        if (!ok) left.push(`${step.what}: ${step.method} ${step.path} → ${res.status()}`);
      } catch (error) {
        left.push(`${step.what}: ${step.method} ${step.path} failed (${(error as Error).message.split("\n")[0]})`);
      }
    }
  } finally {
    await context.dispose();
  }
  if (left.length) {
    throw new Error(`run ${id} left test data behind:\n  ${left.join("\n  ")}`);
  }
  clearCleanup(id);
  console.log(`e2e run ${id}: cleaned up ${steps.length} item(s)`);
}
