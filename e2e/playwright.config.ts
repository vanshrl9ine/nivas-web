import fs from "node:fs";
import path from "node:path";

import { defineConfig, devices } from "@playwright/test";

import { API_URL, BASE_URL, LEGAL } from "./env";

/**
 * Playwright for the website (QA2-A; test-strategy §2.4).
 *
 *   npm run e2e                      every project
 *   npm run e2e:seo                  raw-HTTP and JS-disabled SEO checks (UAT-100…126)
 *   npm run e2e:journeys             desktop and mobile journeys
 *   npm run e2e -- --list            what would run, without servers
 *   npm run e2e:pending              checks still waiting on a ticket (e2e/pending.json)
 *
 * Browsers: the preinstalled Chromium in /opt/pw-browsers, matching the pinned
 * @playwright/test 1.63.0. Never run `playwright install`.
 */

if (!process.env.PLAYWRIGHT_BROWSERS_PATH && fs.existsSync("/opt/pw-browsers")) {
  process.env.PLAYWRIGHT_BROWSERS_PATH = "/opt/pw-browsers";
}

const CI = Boolean(process.env.CI);
/** `E2E_RESULTS_DIR`: where reports, results.json and failure screenshots go (CI keeps one per step). */
const RESULTS = process.env.E2E_RESULTS_DIR ? path.resolve(process.env.E2E_RESULTS_DIR) : path.join(__dirname, ".results");
/**
 * `E2E_BROWSER_CHANNEL=chrome`: drive the machine's installed Google Chrome instead of the bundled
 * Chromium. The GitHub runner has Chrome but no Playwright browsers, and we never run `playwright install`.
 */
const CHANNEL = process.env.E2E_BROWSER_CHANNEL ? { channel: process.env.E2E_BROWSER_CHANNEL } : {};

/** `E2E_START_SERVERS=1`: start the mock API and `next start` (on an existing build) for the run. */
function webServers() {
  if (process.env.E2E_START_SERVERS !== "1") return undefined;
  const apiPort = new URL(API_URL).port || "9110";
  const webPort = new URL(BASE_URL).port || "3110";
  return [
    {
      command: `node e2e/mock-api/server.mjs --port ${apiPort} --quiet`,
      url: `${API_URL}/__fixtures`,
      cwd: path.join(__dirname, ".."),
      reuseExistingServer: !CI,
      timeout: 30_000,
    },
    {
      command: `npx next start -p ${webPort}`,
      // The home page, not robots.txt: Playwright only accepts statuses below 404 and robots.txt is
      // still missing on builds before FE1-03.
      url: `${BASE_URL}/`,
      cwd: path.join(__dirname, ".."),
      reuseExistingServer: !CI,
      timeout: 60_000,
      env: {
        NIVAS_ENV: process.env.E2E_NIVAS_ENV || "production",
        NIVAS_INTERNAL_API_BASE_URL: API_URL,
        NIVAS_INTERNAL_API_KEY: process.env.NIVAS_INTERNAL_API_KEY || "e2e-edge-key",
        // DEC-112 a: production refuses to start without them (test values unless set).
        NIVAS_LEGAL_NAME: LEGAL.name,
        NIVAS_LEGAL_REGISTERED_OFFICE: LEGAL.registeredOffice,
        NIVAS_LEGAL_GRIEVANCE_OFFICER: LEGAL.grievanceOfficer,
        NIVAS_LEGAL_GRIEVANCE_OFFICER_DESIGNATION: LEGAL.grievanceDesignation,
        NIVAS_LEGAL_GRIEVANCE_OFFICER_PHONE: LEGAL.grievancePhone,
        NIVAS_MAIL_DOMAIN: LEGAL.mailDomain,
        NIVAS_LEGAL_APPROVED_ON: LEGAL.approvedOn,
      },
    },
  ];
}

export default defineConfig({
  testDir: __dirname,
  testMatch: "**/*.spec.ts",
  testIgnore: ["**/mock-api/**", "**/node_modules/**"],
  outputDir: path.join(RESULTS, "artifacts"),
  globalSetup: "./global-setup.ts",
  globalTeardown: "./global-teardown.ts",
  fullyParallel: true,
  forbidOnly: CI,
  // The shared stack rate-limits per IP (test-strategy §3.1 rule 4).
  workers: Number(process.env.E2E_WORKERS) || 2,
  timeout: 45_000,
  expect: { timeout: 7_000 },
  reporter: [
    [CI ? "dot" : "list"],
    ["./reporters/pending-reporter.ts"],
    ["json", { outputFile: path.join(RESULTS, "results.json") }],
    ["html", { outputFolder: path.join(RESULTS, "report"), open: "never" }],
  ],
  use: {
    baseURL: BASE_URL,
    // Traces stay off by default here (pass --trace on-first-retry in CI when wanted).
    trace: "off",
    screenshot: "only-on-failure",
    video: "off",
    locale: "en-IN",
    timezoneId: "Asia/Kolkata",
    actionTimeout: 10_000,
    navigationTimeout: 20_000,
  },
  webServer: webServers(),
  projects: [
    {
      // What a crawler receives: raw responses (request fixture, no redirects
      // followed) and pages rendered with JavaScript off. Never retried.
      name: "seo",
      testMatch: "seo/**/*.spec.ts",
      retries: 0,
      use: { ...devices["Desktop Chrome"], ...CHANNEL, javaScriptEnabled: false, screenshot: "off" },
    },
    {
      name: "desktop",
      testIgnore: ["seo/**", "**/mock-api/**"],
      grepInvert: /@mobile-only/,
      retries: CI ? 1 : 0,
      use: { ...devices["Desktop Chrome"], ...CHANNEL, viewport: { width: 1280, height: 800 } },
    },
    {
      // T-14: 390×664, touch, mobile user agent. Runs tests tagged @mobile or @mobile-only.
      name: "mobile",
      testIgnore: ["seo/**", "**/mock-api/**"],
      grep: /@mobile/,
      retries: CI ? 1 : 0,
      use: {
        ...devices["Pixel 7"],
        ...CHANNEL,
        viewport: { width: 390, height: 664 },
      },
    },
  ],
});
