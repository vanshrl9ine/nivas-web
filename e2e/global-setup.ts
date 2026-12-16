import { request, type FullConfig } from "@playwright/test";

import { API_URL, BASE_URL, NIVAS_ENV, SITE_URL, STRICT } from "./env";
import { runId } from "./fixtures/run";

/**
 * Prints the run id and the targets, and fails fast with one clear message when
 * the website or the API is not answering (instead of hundreds of timeouts).
 */
export default async function globalSetup(config: FullConfig): Promise<void> {
  const id = runId();
  const projects = config.projects.map((p) => p.name).join(", ");
  console.log(
    `e2e run ${id}: site ${BASE_URL} (canonical ${SITE_URL}, NIVAS_ENV=${NIVAS_ENV}), API ${API_URL}` +
      `${STRICT ? ", strict" : ""}; projects ${projects}`,
  );

  const context = await request.newContext();
  try {
    const problems: string[] = [];
    for (const [name, url] of [
      ["website (E2E_BASE_URL)", `${BASE_URL}/robots.txt`],
      ["API (E2E_API_URL)", `${API_URL}/api/v1/places/cities`],
    ] as const) {
      try {
        const res = await context.get(url, { maxRedirects: 0, timeout: 10_000 });
        if (res.status() >= 500) problems.push(`${name}: ${url} answered ${res.status()}`);
      } catch (error) {
        problems.push(`${name}: ${url} is not reachable (${(error as Error).message.split("\n")[0]})`);
      }
    }
    if (problems.length) {
      throw new Error(
        `e2e targets are not up:\n  ${problems.join("\n  ")}\n` +
          "Start the mock (npm run mock-api -- --port 9110) and the website (next build && next start -p 3110), " +
          "or point E2E_BASE_URL / E2E_API_URL at running ones (e2e/README.md).",
      );
    }
  } finally {
    await context.dispose();
  }
}
