import {
  test as base,
  expect,
  request as playwrightRequest,
  type PlaywrightTestArgs,
  type PlaywrightTestOptions,
  type PlaywrightWorkerArgs,
  type PlaywrightWorkerOptions,
  type TestDetails,
  type TestInfo,
} from "@playwright/test";

import { BLOCKED_HOSTS } from "../env";
import { Crawler } from "../seo/lib/crawler";
import { buildManifest, type Manifest } from "../seo/lib/manifest";
import { Api, MockControl } from "./api";
import { DataLayer } from "./datalayer";
import { ANNOTATION, pendingFor, STRICT, summarizeError } from "./pending";
import { runId } from "./run";

/**
 * The suites' `test`: Playwright's, plus
 * - `api` (worker): typed API helpers against E2E_API_URL;
 * - `mock` (worker): the mock API's controls (fails on a real gateway);
 * - `scenario` (test): mock scenario switches, cleared again after the test;
 * - `dataLayer` (test): GA calls recorded from the first script on (fixtures/datalayer.ts);
 * - `pageErrors` (test): uncaught page errors, for "renders without errors" checks;
 * - `runId` (worker): this run's tag (fixtures/run.ts);
 * - `crawler` (worker): raw responses and their JavaScript-off DOM, cached (seo/lib/crawler.ts);
 * - `manifest` (worker): the SEO URL manifest built from the API (seo/lib/manifest.ts).
 * Every browser context blocks the analytics hosts, so no test traffic reaches GA.
 */

export interface E2EFixtures {
  dataLayer: DataLayer;
  pageErrors: Error[];
  scenario: (switches: Record<string, string | null>) => Promise<void>;
  blockExternal: void;
}

export interface E2EWorkerFixtures {
  api: Api;
  mock: MockControl;
  runId: string;
  crawler: Crawler;
  manifest: Manifest;
}

export const test = base.extend<E2EFixtures, E2EWorkerFixtures>({
  api: [
    async ({}, provide) => {
      const context = await playwrightRequest.newContext();
      await provide(new Api(context));
      await context.dispose();
    },
    { scope: "worker" },
  ],
  mock: [async ({ api }, provide) => provide(new MockControl(api)), { scope: "worker" }],
  runId: [async ({}, provide) => provide(runId()), { scope: "worker" }],
  crawler: [
    async ({ api, browser }, provide) => {
      const crawler = new Crawler(api.request, browser);
      await provide(crawler);
      await crawler.close();
    },
    { scope: "worker" },
  ],
  manifest: [async ({ api }, provide) => provide(await buildManifest(api)), { scope: "worker", timeout: 60_000 }],

  blockExternal: [
    async ({ context }, provide) => {
      for (const host of BLOCKED_HOSTS) {
        await context.route(`https://${host}/**`, (route) => route.abort("blockedbyclient"));
      }
      await provide();
    },
    { auto: true },
  ],

  dataLayer: async ({ page }, provide) => {
    const layer = new DataLayer(page);
    await layer.install();
    await provide(layer);
  },

  pageErrors: async ({ page }, provide) => {
    const errors: Error[] = [];
    page.on("pageerror", (error) => errors.push(error));
    await provide(errors);
  },

  scenario: async ({ mock }, provide) => {
    const touched = new Set<string>();
    await provide(async (switches) => {
      Object.keys(switches).forEach((key) => touched.add(key));
      await mock.scenario(switches);
    });
    if (touched.size) await mock.scenario(Object.fromEntries([...touched].map((key) => [key, null])));
  },
});

export { expect };

type CheckArgs = PlaywrightTestArgs &
  PlaywrightTestOptions &
  PlaywrightWorkerArgs &
  PlaywrightWorkerOptions &
  E2EFixtures &
  E2EWorkerFixtures;

export type CheckBody = (args: CheckArgs, testInfo: TestInfo) => Promise<void>;

type TestFn = Parameters<typeof test>[2];

/**
 * One check, declared in the spec file so reports point at it:
 *
 *   test(...check("seo.canonical.listing", "UAT-104 listing pages are self-canonical", async ({ request }) => {…}));
 *
 * The id is stable (titles may change) and is what `e2e/pending.json` lists.
 * A pending check still runs; its failure is reported as PENDING, not as a
 * failed test, unless E2E_STRICT is set (fixtures/pending.ts). Assert with
 * plain `expect` (it throws); collect per-URL problems into one list and
 * assert it is empty, so one check reports every offending URL in one message.
 */
export function check(
  id: string,
  title: string,
  body: CheckBody,
  details: TestDetails = {},
): [string, TestDetails, TestFn] {
  const pending = pendingFor(id);
  const tags = [details.tag ?? []].flat();
  if (pending) tags.push("@pending");
  const fullTitle = `${title} [${id}]${pending ? ` (pending ${pending.ticket})` : ""}`;

  const run = async (args: CheckArgs, testInfo: TestInfo): Promise<void> => {
    testInfo.annotations.push({ type: ANNOTATION.check, description: id });
    if (!pending) return body(args, testInfo);

    testInfo.annotations.push({ type: ANNOTATION.pending, description: pending.note ? `${pending.ticket}: ${pending.note}` : pending.ticket });
    if (STRICT) return body(args, testInfo);

    // Keep a pending check's hang from becoming a timeout failure: give it the
    // test's budget minus a margin, then report what it was waiting for. The
    // budget is read again when it runs out, so a body that raised its own
    // timeout (testInfo.setTimeout) keeps the time it asked for.
    const started = Date.now();
    const budget = () => (testInfo.timeout > 0 ? Math.max(1000, testInfo.timeout - 3000) : 0);
    let timer: NodeJS.Timeout | undefined;
    const deadline =
      budget() > 0
        ? new Promise<never>((_, reject) => {
            const arm = () => {
              const left = budget() - (Date.now() - started);
              if (budget() > 0 && left > 0) timer = setTimeout(arm, left);
              else if (budget() > 0) reject(new Error(`still running after ${budget()} ms`));
            };
            arm();
          })
        : null;
    try {
      const running = body(args, testInfo);
      await (deadline ? Promise.race([running, deadline]) : running);
    } catch (error) {
      testInfo.annotations.push({ type: ANNOTATION.pendingFailure, description: summarizeError(error) });
      return;
    } finally {
      if (timer) clearTimeout(timer);
    }
    testInfo.annotations.push({
      type: ANNOTATION.fixed,
      description: `passes now: delete "${id}" from e2e/pending.json`,
    });
  };
  // Playwright sets up only the fixtures a test function destructures, which it
  // reads from the function's source text (pinned 1.63.0). The wrapper shows it
  // the body's parameter list, so each check gets exactly the fixtures it names.
  Object.defineProperty(run, "toString", { value: () => body.toString() });
  return [fullTitle, { ...details, tag: tags }, run as TestFn];
}
