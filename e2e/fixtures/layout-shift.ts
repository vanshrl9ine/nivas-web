import type { Page } from "@playwright/test";

/**
 * Layout shifts and CLS for e2e checks (UAT-158, UAT-193): every shift without recent input from the first
 * paint on, with the elements that moved, and CLS as Web Vitals defines it (DEC-81 b).
 */

export type Shift = { t: number; value: number; sources: string[] };

/** Records layout shifts without recent input from the first paint on, with the elements that moved. */
export async function recordLayoutShifts(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const shifts: Shift[] = [];
    Object.defineProperty(window, "__e2eShifts", { value: shifts });
    type LayoutShift = PerformanceEntry & {
      value: number;
      hadRecentInput: boolean;
      sources: Array<{ node?: Node | null; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }>;
    };
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as LayoutShift[]) {
        if (entry.hadRecentInput) continue;
        const sources = entry.sources.slice(0, 3).map((s) => {
          const el = s.node instanceof Element ? s.node : null;
          const name = el ? `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}${el.getAttribute("aria-label") ? `[${el.getAttribute("aria-label")}]` : ""}` : "node";
          const [p, c] = [s.previousRect, s.currentRect];
          return `${name} (${p.x},${p.y} ${p.width}x${p.height} → ${c.x},${c.y} ${c.width}x${c.height})`;
        });
        shifts.push({ t: entry.startTime, value: entry.value, sources });
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
}

/**
 * CLS as Web Vitals defines it: the largest session window of shifts (each under 1 s after the last, the
 * window at most 5 s), with the biggest shift in that window described.
 */
export function clsFrom(shifts: Shift[]): { cls: number; worst: Shift | null } {
  let best = 0;
  let bestWorst: Shift | null = null;
  let windowValue = 0;
  let windowStart = -Infinity;
  let last = -Infinity;
  let worst: Shift | null = null;
  for (const shift of shifts) {
    if (shift.t - last > 1000 || shift.t - windowStart > 5000) {
      windowValue = 0;
      windowStart = shift.t;
      worst = null;
    }
    windowValue += shift.value;
    last = shift.t;
    if (!worst || shift.value > worst.value) worst = shift;
    if (windowValue > best) {
      best = windowValue;
      bestWorst = worst;
    }
  }
  return { cls: best, worst: bestWorst };
}

/** The shifts recorded on the page so far. */
export async function takeShifts(page: Page): Promise<Shift[]> {
  return page.evaluate(() => (window as unknown as { __e2eShifts?: Shift[] }).__e2eShifts ?? []);
}
