import type { Page } from "@playwright/test";

import type { DataLayer, GaEvent } from "../fixtures/datalayer";
import { check, expect, test } from "../fixtures/test";

/**
 * Web Vitals field data (QA2-K, F-35, FE1-19): with analytics consent, a
 * `web_vitals` event per measured metric with its name, value, rating, page
 * template, metric id and navigation type, and never the URL or its query;
 * with consent denied, none. The e2e build has a GA measurement id, and the
 * GA hosts are blocked, so the events are read from the dataLayer only.
 */

const consent = (value: "granted" | "denied") =>
  `try { localStorage.setItem("nivas.analytics.consent", "${value}"); } catch (e) {}`;

/** A query that must never reach GA. */
const QUERY_MARK = "e2evitalsquery";

/** Makes the page report its final LCP, CLS and INP, as a tab switch does (web-vitals reports on `visibilitychange` to hidden). */
async function hide(page: Page): Promise<void> {
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("pagehide"));
  });
}

async function vitalsOf(page: Page, dataLayer: DataLayer, path: string): Promise<GaEvent[]> {
  await page.goto(path);
  await page.locator("main").first().waitFor();
  // After hydration, so the Web Vitals observers are listening before the interaction.
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(500);
  // An interaction, so INP has something to measure and LCP stops listening. web-vitals ignores interactions
  // under 40 ms, so the click and the key press are each made to take about 150 ms, as a slow handler would.
  // The key press counts on its own when something (a sticky bar) takes the click.
  await page.evaluate(() => {
    for (const type of ["pointerdown", "keydown"]) {
      document.addEventListener(type, () => {
        const start = performance.now();
        while (performance.now() - start < 150) { /* a slow handler */ }
      }, { once: true, capture: true });
    }
  });
  await page.locator("main h1, main h2").first().click({ trial: false }).catch(() => undefined);
  await page.keyboard.press("Tab");
  await page.waitForTimeout(500);
  // web-vitals processes interaction entries in an idle callback; on a busy machine that can come after the
  // 500 ms, and an entry not yet processed when the page hides is not reported. Let the idle work run first.
  for (let i = 0; i < 2; i += 1) {
    await page.evaluate(() => new Promise<void>((resolve) => requestIdleCallback(() => resolve(), { timeout: 3000 })));
  }
  await hide(page);
  await page.waitForTimeout(500);
  return dataLayer.events("web_vitals");
}

test(...check("account.analytics.web-vitals", "UAT-233 with consent, home, city and listing pages send web_vitals for LCP, CLS and TTFB (and INP after an interaction) with name, value, rating, page_type, metric id and navigation type, and no URL or query", async ({ page, mock, dataLayer }) => {
  const { named } = await mock.fixtures();
  await page.addInitScript({ content: consent("granted") });
  const pages: Array<[string, string]> = [
    [`/?utm_source=${QUERY_MARK}`, "home"],
    [`/city/bengaluru?ref=${QUERY_MARK}`, "city"],
    [`/properties/${named.liveRentOwnerPrivate.id}?from=${QUERY_MARK}`, "listing"],
  ];
  const problems: string[] = [];
  for (const [path, pageType] of pages) {
    const events = await vitalsOf(page, dataLayer, path);
    const names = new Set(events.map((e) => e.params.metric_name));
    for (const metric of ["LCP", "CLS", "TTFB"]) if (!names.has(metric)) problems.push(`${path}: no ${metric} (saw ${[...names].join(", ") || "none"})`);
    if (!names.has("INP")) problems.push(`${path}: no INP after a click and a key press`);
    for (const e of events) {
      const p = e.params;
      const where = `${path} ${String(p.metric_name)}`;
      if (typeof p.value !== "number" || !Number.isFinite(p.value)) problems.push(`${where}: value ${JSON.stringify(p.value)}`);
      if (!["good", "needs-improvement", "poor"].includes(String(p.rating))) problems.push(`${where}: rating ${JSON.stringify(p.rating)}`);
      if (p.page_type !== pageType) problems.push(`${where}: page_type ${JSON.stringify(p.page_type)}, expected "${pageType}"`);
      if (typeof p.metric_id !== "string" || !p.metric_id) problems.push(`${where}: no metric_id`);
      if (typeof p.navigation_type !== "string" || !p.navigation_type) problems.push(`${where}: no navigation_type`);
      const text = JSON.stringify(p);
      if (text.includes(QUERY_MARK) || /https?:\/\/|\/properties\/|\/city\//.test(text)) problems.push(`${where}: carries the URL or its query: ${text}`);
    }
  }
  expect(problems).toEqual([]);
}));

test(...check("account.analytics.web-vitals-denied", "UAT-233 with analytics consent denied, no web_vitals event is sent", async ({ page, mock, dataLayer }) => {
  const { named } = await mock.fixtures();
  await page.addInitScript({ content: consent("denied") });
  const sent: string[] = [];
  for (const path of ["/", `/properties/${named.liveRentOwnerPrivate.id}`]) {
    const events = await vitalsOf(page, dataLayer, path);
    for (const e of events) sent.push(`${path}: ${String(e.params.metric_name)}`);
  }
  expect(sent).toEqual([]);
}));
