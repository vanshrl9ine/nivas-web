import { check, expect, test } from "../fixtures/test";
import { dismissConsent, scrollsSideways } from "../fixtures/ui";

/**
 * Mobile journeys at 390×664 (QA2-D `mobile.spec.ts`, T-14): only the mobile
 * project runs them (`@mobile-only`).
 */

test(...check("journey.mobile.no-sideways-scroll", "UAT-080 no sideways scroll on home, city, search, detail and sign-in at 390 px", async ({ page, mock }) => {
  const { named } = await mock.fixtures();
  const problems: string[] = [];
  for (const path of ["/", "/city/bengaluru", "/search?city=bengaluru", `/properties/${named.liveRentOwnerPrivate.id}`, "/login"]) {
    await page.goto(path);
    await dismissConsent(page);
    await page.waitForLoadState("networkidle");
    const wide = await scrollsSideways(page);
    if (wide) problems.push(`${path}: scrollWidth ${wide.scrollWidth} > ${wide.innerWidth}`);
  }
  expect(problems).toEqual([]);
}, { tag: "@mobile-only" }));

test(...check("journey.mobile.contact-reachable", "UAT-083, UAT-193 a listing has a sticky contact bar at 390 px that stays in view while scrolling", async ({ page, mock }) => {
  const { named } = await mock.fixtures();
  await page.goto(`/properties/${named.liveRentOwnerPrivate.id}`);
  await dismissConsent(page);
  // The bar steps aside while the full contact card is on screen (FE2-04), so scroll past the card to the
  // end of the page (a wheel event does not scroll a touch viewport).
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(500);
  const bar = page.getByRole("button", { name: /enquire|show phone|call/i }).or(page.getByRole("link", { name: /enquire|call/i }));
  const inView = await bar.evaluateAll((els) =>
    els.some((el) => {
      const r = el.getBoundingClientRect();
      // Pinned by the element itself or any ancestor (computed position, not class names).
      let pinned = false;
      for (let e: Element | null = el; e && !pinned; e = e.parentElement) pinned = ["fixed", "sticky"].includes(getComputedStyle(e).position);
      return r.height > 0 && r.top >= 0 && r.bottom <= window.innerHeight && pinned;
    }),
  );
  expect(inView, "a fixed or sticky Enquire / Show phone control is on screen after scrolling").toBe(true);
}, { tag: "@mobile-only" }));
