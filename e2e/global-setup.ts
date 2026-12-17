import { request, type FullConfig } from "@playwright/test";

import { API_URL, BASE_URL, NIVAS_ENV, REVALIDATE_KEY, SITE_URL, STRICT } from "./env";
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
    if (!problems.length) await warmHome(context);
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

/**
 * DEC-46-fe1 (i): `next build` prerenders `/` as a shell without API reads, and the first revalidation
 * (≤ 300 s after the build) fills in the city tiles and rails. UAT-100 checks the filled page, so the run
 * waits here until `/` links a city.
 *
 * DEC-111: when the run knows the website's NIVAS_REVALIDATE_KEY (E2E_REVALIDATE_KEY), it first calls
 * `POST /api/internal/revalidate`, as a deploy does, and `/` fills in within seconds. Without the key, or
 * if the warm-up doesn't answer 200, the long wait stays the fallback: each request past the 300 s also
 * triggers that revalidation. `E2E_HOME_WARMUP_SECONDS` caps the wait (default 330; 0 skips it). If it
 * runs out, the home checks report the shell themselves.
 */
async function warmHome(context: import("@playwright/test").APIRequestContext): Promise<void> {
  const limit = Number(process.env.E2E_HOME_WARMUP_SECONDS ?? 330) * 1000;
  if (!limit) return;
  const cities = await context.get(`${API_URL}/api/v1/places/cities`).then((r) => r.json()).catch(() => []);
  if (!Array.isArray(cities) || !cities.some((c: { active?: boolean }) => c.active !== false)) return;
  const started = Date.now();
  const how = (await warmUp(context)) ? "DEC-111 warm-up" : "DEC-46 build shell";
  for (let look = 0; ; look += 1) {
    const html = await context.get(`${BASE_URL}/`, { timeout: 20_000 }).then((r) => r.text()).catch(() => "");
    if (/href="\/city\/[a-z0-9-]+"/.test(html)) {
      if (look > 0 || how === "DEC-111 warm-up") console.log(`e2e: / filled in after ${Math.round((Date.now() - started) / 1000)} s (${how})`);
      return;
    }
    if (look === 0) console.log(`e2e: / is still the build shell (DEC-46 i); waiting for its revalidation (${how})`);
    if (Date.now() - started > limit) {
      console.log(`e2e: / still has no city links after ${limit / 1000} s; the home checks will say so`);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, how === "DEC-111 warm-up" && look < 10 ? 1_000 : 5_000));
  }
}

/** DEC-111 warm-up; true when the website took it (200). Never throws: the long wait is the fallback. */
async function warmUp(context: import("@playwright/test").APIRequestContext): Promise<boolean> {
  if (!REVALIDATE_KEY) return false;
  try {
    const res = await context.post(`${BASE_URL}/api/internal/revalidate`, {
      headers: { "X-Nivas-Revalidate-Key": REVALIDATE_KEY },
      maxRedirects: 0,
      timeout: 20_000,
    });
    if (res.ok()) {
      const body = (await res.json().catch(() => ({}))) as { revalidated?: unknown };
      console.log(`e2e: DEC-111 warm-up revalidated ${Array.isArray(body.revalidated) ? body.revalidated.length : "?"} paths`);
      return true;
    }
    console.log(`e2e: DEC-111 warm-up answered ${res.status()} (is NIVAS_REVALIDATE_KEY set on the website?); falling back to the long wait`);
  } catch (error) {
    console.log(`e2e: DEC-111 warm-up failed (${(error as Error).message.split("\n")[0]}); falling back to the long wait`);
  }
  return false;
}
