import type { Page } from "@playwright/test";

import { createRunAccount, dismissConsent, organicListingLinks, signInWithEmail } from "../fixtures/ui";
import { check, expect, test } from "../fixtures/test";
import { findPersonalData } from "../pii.mjs";

/**
 * Placement e2e (QA2-I, F-01…F-04, PL-4…PL-9) on `/search` against the mock's
 * placements: the promoted top slots, their label and explainer, the organic
 * order left untouched, GA promotion events, the 390 px limits, and no
 * promotion on private pages. Surfaces are FE2-05/FE2-06 (and FE1-10 on the
 * server pages); until they merge these checks are pending.
 */

const QUERY = "city=bengaluru&listingType=RENT&bedrooms=2";

interface Promoted {
  top: Array<{ placementId: string; creativeSlot: string; listing: { id: string; title: string } }>;
}
interface SearchPage {
  results: { content: Array<{ id: string; title: string }> };
}

/** Promoted cards in page order: elements marked as promoted (PL-4), with the title text they show. */
async function promotedCards(page: Page): Promise<Array<{ text: string; top: number; href: string | null }>> {
  return page.evaluate(() => {
    const marked = [...document.querySelectorAll("main [data-promoted], main [data-placement-id]")];
    const labelled = [...document.querySelectorAll("main article, main li, main [data-card]")].filter((card) =>
      [...card.querySelectorAll("*")].some((el) => el.children.length === 0 && /^\s*promoted\s*$/i.test(el.textContent ?? "")),
    );
    const cards = [...new Set([...marked, ...labelled])].filter((el) => !marked.some((m) => m !== el && m.contains(el)));
    return cards
      .map((el) => ({
        text: el.textContent?.replace(/\s+/g, " ").trim() ?? "",
        top: el.getBoundingClientRect().top + window.scrollY,
        href: el.querySelector("a[href*='/properties/']")?.getAttribute("href") ?? null,
      }))
      .sort((a, b) => a.top - b.top);
  });
}

async function firstOrganicTop(page: Page): Promise<number> {
  return page.evaluate(() => {
    const promoted = (a: Element) =>
      Boolean(a.closest("[data-promoted], [data-placement-id]")) ||
      [...(a.closest("article, li, [data-card]") ?? a).querySelectorAll("*")].some(
        (el) => el.children.length === 0 && /^\s*promoted\s*$/i.test(el.textContent ?? ""),
      );
    const first = [...document.querySelectorAll("main a[href*='/properties/']")].find((a) => !promoted(a));
    return first ? first.getBoundingClientRect().top + window.scrollY : Number.POSITIVE_INFINITY;
  });
}

async function openSearch(page: Page, query: string): Promise<void> {
  await page.goto(`/search?${query}`);
  await dismissConsent(page);
  await page.locator("main a[href*='/properties/']").first().waitFor();
}

test(...check("placement.search-top", "UAT-147, UAT-151 the SEARCH_TOP home shows above organic #1 on a matching search and not on others", async ({ page, api }) => {
  const promoted = await api.get<Promoted>("/search/promoted", { params: { city: "bengaluru", listingType: "RENT", bedrooms: 2, surfaces: "SEARCH_TOP" } });
  expect(promoted.top.length, "the mock serves SEARCH_TOP for this query").toBeGreaterThan(0);
  const titles = promoted.top.map((p) => p.listing.title);
  const problems: string[] = [];

  await openSearch(page, QUERY);
  await expect.poll(async () => (await promotedCards(page)).length, { message: "promoted cards on a matching search" }).toBeGreaterThan(0);
  const cards = await promotedCards(page);
  const organicTop = await firstOrganicTop(page);
  for (const card of cards) {
    if (!titles.some((t) => card.text.includes(t.slice(0, 20)))) problems.push(`promoted card "${card.text.slice(0, 50)}" is not a served placement`);
  }
  if (!cards.some((c) => c.top < organicTop)) problems.push("no promoted card above organic #1");

  for (const other of ["city=bengaluru&listingType=SALE&bedrooms=2", "city=pune&listingType=RENT&bedrooms=2", "city=bengaluru&listingType=RENT&bedrooms=3"]) {
    await openSearch(page, other);
    await page.waitForTimeout(1_000);
    const shown = (await promotedCards(page)).filter((c) => titles.some((t) => c.text.includes(t.slice(0, 20))));
    if (shown.length) problems.push(`${other}: shows the 2 BHK rent placement`);
  }
  expect(problems).toEqual([]);
}));

test(...check("placement.label-explainer", "UAT-145 every promoted card says \"Promoted\" and explains why it is there", async ({ page }) => {
  await openSearch(page, QUERY);
  await expect.poll(async () => (await promotedCards(page)).length).toBeGreaterThan(0);
  const about = page.getByRole("button", { name: /about promoted listings/i }).first();
  await about.focus();
  await about.press("Enter");
  await expect(page.getByText("Sellers pay to show this home here. It matches your search.").first()).toBeVisible();
}));

test(...check("placement.organic-untouched", "UAT-146 the organic results are the API's organic page, in order, with promotions on top of them", async ({ page, api }) => {
  const organic = await api.get<SearchPage>("/search", { params: { city: "bengaluru", listingType: "RENT", bedrooms: 2 } });
  await openSearch(page, QUERY);
  await expect.poll(async () => (await organicListingLinks(page)).length).toBe(organic.results.content.length);
  const shown = (await organicListingLinks(page)).map((c) => c.text);
  const problems = organic.results.content
    .map((l, i) => (shown[i]?.includes(l.title.slice(0, 20)) ? null : `organic #${i + 1}: want "${l.title}", page has "${(shown[i] ?? "").slice(0, 50)}"`))
    .filter((p): p is string => p !== null);
  expect(problems).toEqual([]);
}));

test(...check("placement.ga-events", "UAT-148 view_promotion and select_promotion carry the PL-8 params and no personal data", async ({ page, dataLayer }) => {
  await openSearch(page, QUERY);
  await expect.poll(async () => (await promotedCards(page)).length).toBeGreaterThan(0);
  const views = await dataLayer.waitFor("view_promotion");
  const problems: string[] = [];
  const params = views[0].params as Record<string, unknown>;
  for (const key of ["promotion_id", "promotion_name", "creative_slot", "location_id", "items"]) {
    if (params[key] === undefined || params[key] === "") problems.push(`view_promotion has no ${key}`);
  }
  if (!/^search_top_\d+$/.test(String(params.creative_slot))) problems.push(`creative_slot "${String(params.creative_slot)}"`);
  if (params.location_id !== "bengaluru") problems.push(`location_id "${String(params.location_id)}" (want the city slug)`);
  const first = (await promotedCards(page))[0];
  if (first?.href) await page.locator(`main a[href="${first.href}"]`).first().click();
  const selects = await dataLayer.waitFor("select_promotion");
  if (selects[0].params.promotion_id !== params.promotion_id) problems.push("select_promotion is for another promotion");
  for (const found of findPersonalData(JSON.stringify(await dataLayer.events()))) problems.push(`dataLayer carries ${found.kind} "${found.value}"`);
  expect(problems).toEqual([]);
}));

test(...check("placement.private-pages", "UAT-163 no promotion and no view_promotion on private pages", async ({ page, api, dataLayer }) => {
  const seeker = await createRunAccount(api, "SEEKER", "private-pages");
  await signInWithEmail(page, seeker.email, seeker.password, "/shortlist");
  const problems: string[] = [];
  for (const path of ["/shortlist", "/saved-searches", "/notifications", "/dashboard", "/account", "/login"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    if ((await promotedCards(page)).length) problems.push(`${path}: shows a promoted card`);
  }
  if ((await dataLayer.events("view_promotion")).length > 0) problems.push("view_promotion fired on a private page");
  expect(problems).toEqual([]);
}));

test(...check("placement.mobile-limits", "UAT-157 at 390 px at most 2 promoted cards come before organic #1", async ({ page }) => {
  await openSearch(page, QUERY);
  await expect.poll(async () => (await promotedCards(page)).length).toBeGreaterThan(0);
  const organicTop = await firstOrganicTop(page);
  const before = (await promotedCards(page)).filter((c) => c.top < organicTop).length;
  expect(before, "promoted cards before organic #1").toBeLessThanOrEqual(2);
  expect(before, "promoted cards before organic #1").toBeGreaterThan(0);
}, { tag: "@mobile-only" }));
