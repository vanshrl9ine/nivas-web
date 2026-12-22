import type { Page } from "@playwright/test";

import { BASE_URL } from "../env";
import { ACCOUNTS } from "../fixtures/accounts";
import { clsFrom, recordLayoutShifts, takeShifts } from "../fixtures/layout-shift";
import { check, expect, test } from "../fixtures/test";
import { dismissConsent, scrollsSideways, signInWithEmail } from "../fixtures/ui";

/**
 * The search box's suggestions on the home, city and search pages: places are
 * chosen as filters, typed text still searches as text, and suggestions that
 * are slow or failing never get in the way. Recent searches stay in this
 * browser until cleared or signed out.
 */

const RECENT_KEY = "nivas.recentSearches";

const searchBox = (page: Page) => page.getByRole("combobox", { name: "Search listings" });
const options = (page: Page) => page.getByRole("listbox", { name: "Search suggestions" }).getByRole("option");
const group = (page: Page, name: string) => page.getByRole("group", { name });

/** Opens a page and waits until the search box answers: before that, typing has no suggestions. */
async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await dismissConsent(page);
  await page.waitForLoadState("networkidle");
}

const query = (page: Page) => Object.fromEntries(new URL(page.url()).searchParams);

const KORAMANGALA = { city: "Bengaluru", localitySlugs: "bengaluru-koramangala" };

test(...check("seeker.suggest.keyboard", "Typing \"kor\" and choosing Koramangala with the arrow keys and Enter searches that locality", async ({ page }) => {
  await open(page, "/");
  const box = searchBox(page);
  await box.pressSequentially("kor");
  await expect(group(page, "Localities").getByRole("option")).toHaveText([/^Koramangala, Bengaluru\s*\d+ homes?$/]);
  await expect(group(page, "Matching homes").getByRole("option").first()).toBeVisible();
  await expect(box).toHaveAttribute("aria-expanded", "true");
  await expect(box, "nothing is highlighted before the arrow keys").not.toHaveAttribute("aria-activedescendant");
  await expect(page.getByText(/^\d+ suggestions available$/)).toBeAttached();

  await box.press("ArrowDown");
  const first = options(page).first();
  await expect(first).toHaveAttribute("aria-selected", "true");
  expect(await box.getAttribute("aria-activedescendant")).toBe(await first.getAttribute("id"));
  await box.press("Enter");
  await expect(page).toHaveURL(/\/search\?/);
  expect(query(page)).toEqual(KORAMANGALA);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Homes in Koramangala, Bengaluru");
  await expect(searchBox(page)).toHaveValue("");
}));

test(...check("seeker.suggest.tap", "At 390 px, tapping Koramangala searches that locality; rows are at least 44 px and nothing scrolls sideways", async ({ page }) => {
  await open(page, "/");
  await searchBox(page).tap();
  await searchBox(page).pressSequentially("kor");
  await expect(options(page).first()).toBeVisible();
  const heights = await options(page).evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
  expect(heights.filter((height) => height < 44)).toEqual([]);
  expect(await searchBox(page).evaluate((el) => getComputedStyle(el).fontSize), "no zoom on iOS").toBe("16px");
  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 664 });
    expect(await scrollsSideways(page), `${width} px`).toBeNull();
  }
  await group(page, "Localities").getByRole("option", { name: /koramangala/i }).tap();
  await expect(page).toHaveURL(/\/search\?/);
  expect(query(page)).toEqual(KORAMANGALA);
  await expect(options(page)).toHaveCount(0);
}, { tag: "@mobile-only" }));

test(...check("seeker.suggest.keeps-filters", "On /search a chosen city replaces the locality, text and map area; rent, budget and bedrooms stay", async ({ page }) => {
  await open(page, "/search?q=lift&city=Bengaluru&localitySlugs=bengaluru-hebbal&listingType=RENT&maxPrice=90000&bedrooms=2&lat=12.9&lon=77.6&radiusKm=5&sort=DISTANCE&page=1");
  await searchBox(page).fill("bomb");
  // The old name finds the city.
  await group(page, "Cities").getByRole("option", { name: /^Mumbai/ }).click();
  await expect(page).toHaveURL(/city=Mumbai/);
  expect(query(page)).toEqual({ city: "Mumbai", listingType: "RENT", maxPrice: "90000", bedrooms: "2" });
  await expect(searchBox(page)).toHaveValue("");
}, { tag: "@mobile" }));

test(...check("seeker.suggest.text", "Enter without a choice searches the typed text; Escape closes and keeps it; a matching-homes text is searched for", async ({ page }) => {
  await open(page, "/");
  const box = searchBox(page);
  await box.pressSequentially("koramangala");
  await expect(options(page).first()).toBeVisible();
  await box.press("Escape");
  await expect(options(page)).toHaveCount(0);
  await expect(box).toHaveValue("koramangala");
  await box.press("ArrowDown");
  await expect(options(page).first()).toBeVisible();
  await box.press("Enter");
  await expect(page).toHaveURL(/\/search\?q=koramangala$/);

  await searchBox(page).fill("2 bhk in kor");
  await group(page, "Matching homes").getByRole("option", { name: "2 BHK in Koramangala" }).click();
  await expect(page).toHaveURL(/q=2\+BHK\+in\+Koramangala$/);
  await expect(searchBox(page)).toHaveValue("2 BHK in Koramangala");
}));

test(...check("seeker.suggest.pointer", "A list opening under a resting pointer highlights nothing, so Enter still searches the typed text; Tab closes it", async ({ page }) => {
  await open(page, "/");
  const box = searchBox(page);
  const area = (await box.boundingBox())!;
  // Where the first row will be.
  await page.mouse.move(area.x + 60, area.y + area.height + 50);
  await box.focus();
  await box.pressSequentially("kor");
  const first = options(page).first();
  await expect(first).toBeVisible();
  await expect(first).toHaveAttribute("aria-selected", "false");
  await box.press("Tab");
  await expect(options(page)).toHaveCount(0);
  await expect(page.getByRole("search").getByRole("button", { name: "Search" })).toBeFocused();

  await box.focus();
  await box.press("ArrowDown");
  await expect(first).toBeVisible();
  await page.mouse.move(area.x + 80, area.y + area.height + 52);
  await expect(first, "moving the pointer over a row highlights it").toHaveAttribute("aria-selected", "true");
  await page.mouse.move(area.x + 80, area.y - 40);
  await expect(first).toHaveAttribute("aria-selected", "false");
  await box.press("Enter");
  await expect(page).toHaveURL(/\/search\?q=kor$/);
}));

test(...check("seeker.suggest.before-hydration", "Before the page's scripts run, the search box is a plain form that searches the text, in the page's city", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(`${BASE_URL}/city/mumbai`);
  await searchBox(page).fill("lift");
  await searchBox(page).press("Enter");
  await expect(page).toHaveURL(/\/search\?/);
  expect(query(page)).toEqual({ city: "Mumbai", q: "lift" });
  await context.close();
}));

test(...check("seeker.suggest.failure", "Failing, rate-limited or slow suggestions show nothing and never hold up a search", async ({ page, scenario, pageErrors }) => {
  await open(page, "/");
  const box = searchBox(page);
  // Each mode is scoped to its own text: the mock is shared with other workers.
  for (const mode of ["500", "rate-limited", "down"]) {
    const text = `villa ${mode}`;
    await scenario({ suggest: `${mode}@q=villa+${mode}` });
    // A refused connection is no response at all.
    const asked = page.waitForRequest((request) => request.url().includes(`suggest?q=villa+${mode}`));
    await box.fill(text);
    await (await asked).response().catch(() => null);
    await expect(options(page)).toHaveCount(0);
  }
  await scenario({ suggest: "slow:5000@q=baner" });
  await box.fill("baner");
  await page.waitForRequest((request) => request.url().includes("suggest?q=baner"));
  await box.press("Enter");
  await expect(page).toHaveURL(/\/search\?q=baner$/, { timeout: 4_000 });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText('Homes matching "baner"');
  await expect(options(page)).toHaveCount(0);
  expect(pageErrors).toEqual([]);
}));

test(...check("seeker.suggest.city", "A city page, with or without a takeover, suggests and searches in that city, without moving the page", async ({ page }) => {
  await recordLayoutShifts(page);
  for (const [slug, name] of [["mumbai", "Mumbai"], ["bengaluru", "Bengaluru"]]) {
    await open(page, `/city/${slug}`);
    await searchBox(page).fill("a");
    await searchBox(page).pressSequentially("nd");
    if (slug === "mumbai") await expect(group(page, "Localities").getByRole("option")).toHaveText([/^Andheri West, Mumbai/]);
    else await expect(options(page)).toHaveCount(0);
    await searchBox(page).press("Enter");
    await expect(page).toHaveURL(/\/search\?/);
    expect(query(page)).toEqual({ q: "and", city: name });
    const { cls, worst } = clsFrom(await takeShifts(page));
    expect(cls, JSON.stringify(worst)).toBeLessThan(0.1);
  }
}, { tag: "@mobile" }));

test(...check("seeker.suggest.recent", "Recent searches show on an empty box, repeat a search and clear; a phone number is never kept", async ({ page }) => {
  await open(page, "/");
  await searchBox(page).click();
  await expect(options(page)).toHaveCount(0);
  await searchBox(page).fill("villa");
  await searchBox(page).press("Enter");
  await expect(page).toHaveURL(/q=villa/);
  await searchBox(page).fill("98765 43210");
  await searchBox(page).press("Enter");
  await expect(page).toHaveURL(/q=98765/);
  await searchBox(page).fill("kor");
  await group(page, "Localities").getByRole("option", { name: /koramangala/i }).click();
  await expect(page).toHaveURL(/localitySlugs=/);

  await open(page, "/");
  await searchBox(page).click();
  // The locality was chosen while searching for the number: the number went with the text.
  await expect(group(page, "Recent searches").getByRole("option")).toHaveText(["Homes in Koramangala, Bengaluru", 'Homes matching "villa"']);
  expect(await page.evaluate((key) => localStorage.getItem(key), RECENT_KEY)).not.toContain("98765");
  await group(page, "Recent searches").getByRole("option", { name: /villa/ }).click();
  await expect(page).toHaveURL(/\/search\?q=villa$/);

  await open(page, "/");
  await searchBox(page).click();
  await page.getByRole("option", { name: "Clear recent searches" }).click();
  await expect(options(page)).toHaveCount(0);
  await searchBox(page).press("ArrowDown");
  await expect(options(page)).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), RECENT_KEY)).toBeNull();
}, { tag: "@mobile" }));

test(...check("seeker.suggest.sign-out", "Signing out removes the recent searches", async ({ page }) => {
  const seeker = ACCOUNTS.seeker;
  await signInWithEmail(page, seeker.email!, seeker.password, "/search");
  await searchBox(page).fill("villa");
  await searchBox(page).press("Enter");
  await expect(page).toHaveURL(/q=villa/);
  expect(await page.evaluate((key) => localStorage.getItem(key), RECENT_KEY)).toContain("villa");
  await page.getByRole("button", { name: /^account:/i }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/$/);
  expect(await page.evaluate((key) => localStorage.getItem(key), RECENT_KEY)).toBeNull();
  await searchBox(page).click();
  await expect(options(page)).toHaveCount(0);
}));
