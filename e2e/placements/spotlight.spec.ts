import type { Page } from "@playwright/test";

import { check, expect, test } from "../fixtures/test";
import { clsFrom, recordLayoutShifts, takeShifts, type Shift } from "../fixtures/layout-shift";
import { dismissConsent } from "../fixtures/ui";

/**
 * The search spotlight (QA2-I, F-04, PL-6, UAT-158): its own column from
 * 1024 px, inline after organic #min(8, n) below that; an accessible name
 * "Promoted: {home} in {place}" reached by keyboard; `creative_slot
 * search_sidebar_1` in the promotion events; and CLS under 0.1 with and
 * without it. The mock serves SEARCH_SIDEBAR for Bengaluru 3 BHK rentals only.
 */

const WITH_SPOTLIGHT = "city=bengaluru&listingType=RENT&bedrooms=3";
const WITHOUT_SPOTLIGHT = "city=bengaluru&listingType=RENT&bedrooms=1";
const SLOT = "[data-promoted-slot='search_sidebar_1']";

/** Loads a search, waits for its results and promotions to settle, scrolls through it, and returns the CLS. */
async function clsOf(page: Page, query: string): Promise<{ cls: number; worst: Shift | null }> {
  await page.goto(`/search?${query}`);
  await dismissConsent(page);
  await page.locator("main a[href*='/properties/']").first().waitFor();
  await page.waitForLoadState("load");
  await page.waitForTimeout(1_500);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(500);
  return clsFrom(await takeShifts(page));
}

/** The 1-based place of the inline spotlight among the result links (organic and promoted cards in page order). */
async function inlinePlace(page: Page): Promise<{ after: number; organic: number } | null> {
  return page.evaluate((slot) => {
    const spot = [...document.querySelectorAll(slot)].find((el) => el.getClientRects().length > 0);
    if (!spot) return null;
    const organic = [...document.querySelectorAll("main a[href*='/properties/']")].filter(
      (a) => a.getClientRects().length > 0 && !a.closest("[data-promoted-slot], section[aria-label='Promoted homes'], aside"),
    );
    const after = organic.filter((a) => a.compareDocumentPosition(spot) & Node.DOCUMENT_POSITION_FOLLOWING).length;
    return { after, organic: organic.length };
  }, SLOT);
}

test(...check("placement.spotlight", "UAT-158 the spotlight: own column at 1280 px, inline at 800 px after organic #min(8, n), named \"Promoted: …\", reached by keyboard, search_sidebar_1 in its events", async ({ page, dataLayer }) => {
  const problems: string[] = [];
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/search?${WITH_SPOTLIGHT}`);
  await dismissConsent(page);
  const column = page.getByRole("complementary", { name: "Promoted home" });
  await expect(column.locator(SLOT)).toBeVisible();
  const link = column.locator(`${SLOT} a`).first();
  const name = (await link.getAttribute("aria-label")) ?? "";
  if (!/^Promoted: .+ in .+/.test(name)) problems.push(`spotlight accessible name "${name}" (want "Promoted: {home} in {place}")`);
  // Keyboard: Tab from the top of the page reaches the spotlight link.
  await page.locator("body").focus();
  let reached = false;
  for (let i = 0; i < 80 && !reached; i += 1) {
    await page.keyboard.press("Tab");
    reached = await link.evaluate((el) => el === document.activeElement);
  }
  if (!reached) problems.push("the spotlight link is not reached by Tab within 80 presses");
  const views = await dataLayer.waitFor("view_promotion");
  if (!views.some((v) => v.params.creative_slot === "search_sidebar_1")) problems.push("no view_promotion with creative_slot search_sidebar_1");

  await page.setViewportSize({ width: 800, height: 900 });
  await page.goto(`/search?${WITH_SPOTLIGHT}`);
  await page.locator("main a[href*='/properties/']").first().waitFor();
  await expect(page.locator(SLOT).filter({ visible: true }).first()).toBeVisible();
  const place = await inlinePlace(page);
  if (!place) problems.push("800 px: no visible inline spotlight");
  else if (place.after !== Math.min(8, place.organic)) problems.push(`800 px: spotlight after organic #${place.after} (want #${Math.min(8, place.organic)} of ${place.organic})`);
  if (await page.getByRole("complementary", { name: "Promoted home" }).isVisible()) problems.push("800 px: the spotlight column is shown (want inline only)");
  expect(problems).toEqual([]);
}));

test(...check("placement.spotlight-small", "UAT-158 at 390 px the spotlight is inline after organic #min(8, n), named \"Promoted: …\"", async ({ page }) => {
  await page.goto(`/search?${WITH_SPOTLIGHT}`);
  await dismissConsent(page);
  await page.locator("main a[href*='/properties/']").first().waitFor();
  const spot = page.locator(SLOT).filter({ visible: true }).first();
  await expect(spot).toBeVisible();
  const place = await inlinePlace(page);
  expect(place, "a visible inline spotlight").not.toBeNull();
  expect(place!.after, `spotlight after organic #${place!.after} of ${place!.organic}`).toBe(Math.min(8, place!.organic));
  expect((await spot.locator("a").first().getAttribute("aria-label")) ?? "").toMatch(/^Promoted: .+ in .+/);
}, { tag: "@mobile-only" }));

test(...check("placement.cls", "UAT-158 CLS stays under 0.1 on a search with the spotlight and on one without, at 1280 px and 390 px", async ({ page }) => {
  await recordLayoutShifts(page);
  const problems: string[] = [];
  for (const query of [WITH_SPOTLIGHT, WITHOUT_SPOTLIGHT]) {
    const { cls, worst } = await clsOf(page, query);
    if (cls >= 0.1) {
      const moved = worst ? `; largest shift ${worst.value.toFixed(3)} at ${Math.round(worst.t)} ms moved ${worst.sources.join(", ")}` : "";
      problems.push(`/search?${query}: CLS ${cls.toFixed(3)} (want < 0.1)${moved}`);
    }
  }
  expect(problems).toEqual([]);
}, { tag: "@mobile" }));
