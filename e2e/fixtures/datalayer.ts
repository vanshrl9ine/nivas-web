import type { Page } from "@playwright/test";

/**
 * Captures what the website sends to GA, for analytics assertions (QA2-A).
 *
 * The site's facade calls `window.gtag(...)`, which pushes `arguments` onto
 * `window.dataLayer` (src/components/analytics.tsx). The init script below runs
 * before any page script: it makes `dataLayer.push` record a copy of every
 * entry, and defines a recording `gtag` so events are captured even in a build
 * without a measurement id. The site's own consent script replaces `gtag` with
 * one that pushes to the same recorded `dataLayer`. The GA loader itself is
 * blocked by the test fixture (env.BLOCKED_HOSTS), so nothing leaves the browser.
 */

export interface GaEvent {
  name: string;
  params: Record<string, unknown>;
}

const INIT_SCRIPT = `(() => {
  const log = [];
  Object.defineProperty(window, "__e2eDataLayer", { value: log, enumerable: false });
  const copy = (entry) => {
    try {
      const list = entry && typeof entry === "object" && typeof entry.length === "number" && !Array.isArray(entry)
        ? Array.prototype.slice.call(entry) : entry;
      return JSON.parse(JSON.stringify(list));
    } catch (e) { return String(entry); }
  };
  const record = (layer) => {
    if (layer.__e2eRecorded) return layer;
    const push = layer.push.bind(layer);
    Object.defineProperty(layer, "push", { value: (...entries) => {
      for (const entry of entries) log.push(copy(entry));
      return push(...entries);
    }, configurable: true, writable: true });
    Object.defineProperty(layer, "__e2eRecorded", { value: true });
    for (const entry of layer) log.push(copy(entry));
    return layer;
  };
  let current = record([]);
  Object.defineProperty(window, "dataLayer", {
    configurable: true,
    get: () => current,
    set: (value) => { current = Array.isArray(value) ? record(value) : value; },
  });
  window.gtag = function gtag() { window.dataLayer.push(arguments); };
})();`;

export class DataLayer {
  constructor(private readonly page: Page) {}

  /** Installs the recorder on every document this page loads. Call before `goto`. */
  async install(): Promise<void> {
    await this.page.addInitScript({ content: INIT_SCRIPT });
  }

  /** Every entry pushed so far on the current document (gtag calls as arrays). */
  async entries(): Promise<unknown[]> {
    return this.page.evaluate(() => (window as unknown as { __e2eDataLayer?: unknown[] }).__e2eDataLayer ?? []);
  }

  /** `gtag("event", name, params)` calls, oldest first, optionally one name only. */
  async events(name?: string): Promise<GaEvent[]> {
    const all = (await this.entries())
      .filter((e): e is unknown[] => Array.isArray(e) && e[0] === "event" && typeof e[1] === "string")
      .map((e) => ({ name: e[1] as string, params: (e[2] ?? {}) as Record<string, unknown> }));
    return name ? all.filter((e) => e.name === name) : all;
  }

  /** Waits until at least `count` events named `name` were sent, and returns them. */
  async waitFor(name: string, { count = 1, timeout = 5000 } = {}): Promise<GaEvent[]> {
    const deadline = Date.now() + timeout;
    for (;;) {
      const found = await this.events(name);
      if (found.length >= count) return found;
      if (Date.now() > deadline) {
        const seen = (await this.events()).map((e) => e.name);
        throw new Error(`expected ${count} "${name}" event(s) within ${timeout} ms; saw [${seen.join(", ")}]`);
      }
      await this.page.waitForTimeout(100);
    }
  }
}
