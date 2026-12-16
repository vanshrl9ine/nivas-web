import type { Page } from "@playwright/test";

import { ACCOUNTS } from "../fixtures/accounts";
import { CARD, PROMOTED_MARKS, createRunAccount, dismissConsent, organicListingLinks, refOf, signInWithEmail } from "../fixtures/ui";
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

interface Slot {
  surface: string;
  placementId: string;
  creativeSlot: string;
  listing: { id: string; ref: string; title: string };
}
interface Promoted {
  top: Slot[];
  rail?: Slot[];
}
interface SearchPage {
  results: { content: Array<{ id: string; ref: string; title: string }> };
}

/**
 * Promoted cards in page order: elements marked as promoted (PL-4), with their text and link. Cards show
 * the generated headline, not the seller's title (DEC-52-fe1 b), so checks match them by ref.
 */
async function promotedCards(page: Page): Promise<Array<{ text: string; top: number; href: string | null; ref: string | null }>> {
  const cards = await page.evaluate(({ cardSelector }) => {
    const slots = [...document.querySelectorAll("main [data-promoted], main [data-promoted-slot], main [data-placement-id]")];
    const inSection = [...document.querySelectorAll("main section[aria-label='Promoted homes'] a[href*='/properties/']")]
      .map((a) => a.closest(cardSelector) ?? a);
    const marked = [...slots, ...inSection];
    const labelled = [...document.querySelectorAll(`main :is(${cardSelector})`)].filter((card) =>
      [...card.querySelectorAll("*")].some((el) => el.children.length === 0 && /^\s*promoted\s*$/i.test(el.textContent ?? "")),
    );
    // Responsive slots render twice with one copy hidden by CSS (DEC-52-fe1 c): only what is displayed counts.
    const cards = [...new Set([...marked, ...labelled])]
      .filter((el) => !marked.some((m) => m !== el && m.contains(el)))
      .filter((el) => el.getClientRects().length > 0);
    return cards
      .map((el) => ({
        text: el.textContent?.replace(/\s+/g, " ").trim() ?? "",
        top: el.getBoundingClientRect().top + window.scrollY,
        href: (el.matches("a[href*='/properties/']") ? el : el.querySelector("a[href*='/properties/']"))?.getAttribute("href") ?? null,
      }))
      .sort((a, b) => a.top - b.top);
  }, { cardSelector: CARD });
  return cards.map((card) => ({ ...card, ref: card.href ? refOf(card.href) : null }));
}

async function firstOrganicTop(page: Page): Promise<number> {
  return page.evaluate(({ marks, cardSelector }) => {
    const promoted = (a: Element) =>
      Boolean(a.closest(marks)) ||
      [...(a.closest(cardSelector) ?? a).querySelectorAll("*")].some(
        (el) => el.children.length === 0 && /^\s*promoted\s*$/i.test(el.textContent ?? ""),
      );
    const first = [...document.querySelectorAll("main a[href*='/properties/']")].find((a) => !promoted(a) && a.getBoundingClientRect().height > 0);
    return first ? first.getBoundingClientRect().top + window.scrollY : Number.POSITIVE_INFINITY;
  }, { marks: PROMOTED_MARKS, cardSelector: CARD });
}

async function openSearch(page: Page, query: string): Promise<void> {
  await page.goto(`/search?${query}`);
  await dismissConsent(page);
  await page.locator("main a[href*='/properties/']").first().waitFor();
}

test(...check("placement.search-top", "UAT-147, UAT-151 the SEARCH_TOP home shows above organic #1 on a matching search and not on others", async ({ page, api }) => {
  const promoted = await api.get<Promoted>("/search/promoted", { params: { city: "bengaluru", listingType: "RENT", bedrooms: 2, surfaces: "SEARCH_TOP" } });
  expect(promoted.top.length, "the mock serves SEARCH_TOP for this query").toBeGreaterThan(0);
  const refs = promoted.top.map((p) => p.listing.ref);
  const problems: string[] = [];

  await openSearch(page, QUERY);
  await expect.poll(async () => (await promotedCards(page)).length, { message: "promoted cards on a matching search" }).toBeGreaterThan(0);
  const cards = await promotedCards(page);
  const organicTop = await firstOrganicTop(page);
  for (const card of cards) {
    if (!card.ref || !refs.includes(card.ref)) problems.push(`promoted card ${card.href ?? card.text.slice(0, 50)} is not a served placement`);
  }
  if (!cards.some((c) => c.top < organicTop)) problems.push("no promoted card above organic #1");

  for (const other of ["city=bengaluru&listingType=SALE&bedrooms=2", "city=pune&listingType=RENT&bedrooms=2", "city=bengaluru&listingType=RENT&bedrooms=3"]) {
    await openSearch(page, other);
    await page.waitForTimeout(1_000);
    const shown = (await promotedCards(page)).filter((c) => c.ref !== null && refs.includes(c.ref));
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
  const shown = (await organicListingLinks(page)).map((c) => refOf(c.href));
  const problems = organic.results.content
    .map((l, i) => (shown[i] === l.ref ? null : `organic #${i + 1}: want ${l.ref} ("${l.title}"), page has ${shown[i] ?? "nothing"}`))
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
    // Not "networkidle": signed-in pages poll the unread count, so the network never goes quiet.
    await page.goto(path);
    await page.waitForLoadState("load");
    await page.locator("main").first().waitFor();
    await page.waitForTimeout(1_500);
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

test(...check("placement.locality-fill", "UAT-155 one locality: LOCALITY_TOP homes first, then SEARCH_TOP, 3 in all; two localities: no LOCALITY_TOP", async ({ page, api }) => {
  const kora = "city=bengaluru&listingType=RENT&localitySlugs=bengaluru-koramangala";
  const served = await api.get<Promoted>("/search/promoted", {
    params: { city: "bengaluru", listingType: "RENT", localitySlugs: "bengaluru-koramangala", surfaces: "SEARCH_TOP,LOCALITY_TOP" },
  });
  const localityRefs = served.top.filter((t) => t.surface === "LOCALITY_TOP").map((t) => t.listing.ref);
  const allRefs = served.top.map((t) => t.listing.ref);
  expect(localityRefs.length, "the mock has LOCALITY_TOP homes in Koramangala").toBeGreaterThan(0);
  const isOne = (ref: string | null, refs: string[]) => ref !== null && refs.includes(ref);
  const problems: string[] = [];

  await openSearch(page, kora);
  await expect.poll(async () => (await promotedCards(page)).length).toBeGreaterThan(0);
  const cards = (await promotedCards(page)).filter((c) => isOne(c.ref, allRefs));
  if (cards.length !== served.top.length) problems.push(`${cards.length} top promoted cards (want ${served.top.length})`);
  cards.slice(0, localityRefs.length).forEach((c, i) => {
    if (!isOne(c.ref, localityRefs)) problems.push(`top card ${i + 1} is not a LOCALITY_TOP home: ${c.href}`);
  });
  const refsShown = cards.map((c) => c.ref);
  if (new Set(refsShown).size !== refsShown.length) problems.push("a promoted home is shown twice");

  await openSearch(page, `${kora}&localitySlugs=bengaluru-hsr-layout`);
  await page.waitForTimeout(1_000);
  if ((await promotedCards(page)).some((c) => isOne(c.ref, localityRefs))) problems.push("two localities: a LOCALITY_TOP home is shown");
  expect(problems).toEqual([]);
}));

test(...check("placement.alert-sponsor", "UAT-150 the in-app alert shows its sponsored home labelled \"Promoted\" and fires view_promotion (alert_inapp_1)", async ({ page, dataLayer }) => {
  // Read-only on the demo seeker: the seeded alert carries the ALERT_EMAIL sponsor; nothing is clicked or marked read.
  const seeker = ACCOUNTS.seeker;
  await signInWithEmail(page, seeker.email!, seeker.password, "/notifications");
  await expect.poll(async () => (await promotedCards(page)).length, { message: "a promoted block in the inbox" }).toBeGreaterThan(0);
  const views = await dataLayer.waitFor("view_promotion");
  expect(String(views[0].params.creative_slot)).toBe("alert_inapp_1");
}));

test(...check("placement.similar-rail", "UAT-159, UAT-160 the similar-homes rail on a listing holds at most one promoted home, labelled, never the listing itself or a duplicate", async ({ page, api, mock }) => {
  const { named } = await mock.fixtures();
  const viewed = named.liveRentOwnerPrivate;
  const served = await api.get<Promoted>(`/properties/${viewed.id}/similar`).catch(() => null);
  await page.goto(`/properties/${viewed.id}`);
  await dismissConsent(page);
  const rail = page.locator("section, aside").filter({ has: page.getByRole("heading", { name: /similar homes|similar properties|you may also like/i }) }).first();
  await expect(rail, "a similar-homes rail").toBeVisible();
  const items = await rail.locator("a[href*='/properties/']").evaluateAll((as, { marks, cardSelector }) =>
    as.map((a) => ({
      href: new URL((a as HTMLAnchorElement).href).pathname,
      promoted: Boolean(a.closest(marks)) || /\bpromoted\b/i.test(a.closest(cardSelector)?.textContent ?? ""),
    })), { marks: PROMOTED_MARKS, cardSelector: CARD },
  );
  const problems: string[] = [];
  const promotedCount = new Set(items.filter((i) => i.promoted).map((i) => i.href)).size;
  if (promotedCount > 1) problems.push(`${promotedCount} promoted homes in the rail (want at most 1)`);
  const hrefs = [...new Set(items.map((i) => i.href))];
  if (hrefs.some((h) => h.endsWith(viewed.ref) || h.endsWith(viewed.id))) problems.push("the rail shows the listing being viewed");
  if (served === null) problems.push("GET /properties/{id}/similar failed");
  expect(problems).toEqual([]);
}));

test(...check("placement.no-seller-title", "DEC-52(b), DEC-58(a) promoted cards carry no seller title: not in the page or its RSC payload, and no item_name in the promotion events", async ({ page, api, dataLayer }) => {
  const problems: string[] = [];
  for (const path of [`/search?${QUERY}`, "/city/bengaluru"]) {
    await page.goto(path);
    await dismissConsent(page);
    await expect.poll(async () => (await promotedCards(page)).length, { message: `${path}: promoted cards` }).toBeGreaterThan(0);
    await dataLayer.waitFor("view_promotion");
    const html = await page.content();
    const events = JSON.stringify(await dataLayer.events());
    for (const card of await promotedCards(page)) {
      if (!card.ref) continue;
      const { title } = await api.get<{ title: string }>(`/properties/${card.ref}`);
      if (html.includes(title)) problems.push(`${path}: the seller's title "${title}" (${card.ref}) is in the page or its RSC payload`);
      if (events.includes(title)) problems.push(`${path}: the seller's title "${title}" (${card.ref}) is in a GA event`);
    }
    for (const event of [...(await dataLayer.events("view_promotion")), ...(await dataLayer.events("select_promotion"))]) {
      const items = (event.params.items as Array<Record<string, unknown>> | undefined) ?? [];
      if ("item_name" in event.params || items.some((item) => "item_name" in item)) problems.push(`${path}: ${event.name} carries item_name`);
    }
  }
  expect(problems).toEqual([]);
}));

test(...check("placement.select-promotion-only", "PL-8 a click on a promoted card records select_promotion and no select_item", async ({ page, dataLayer }) => {
  await openSearch(page, QUERY);
  await expect.poll(async () => (await promotedCards(page)).length).toBeGreaterThan(0);
  await dataLayer.waitFor("view_promotion");
  const first = (await promotedCards(page))[0];
  expect(first.href, "the promoted card links to its listing").toBeTruthy();
  await page.locator(`main a[href="${first.href}"]`).first().click();
  await dataLayer.waitFor("select_promotion");
  await page.waitForTimeout(500);
  const items = await dataLayer.events("select_item");
  expect(items.map((e) => e.params), "select_item sent for a promoted card").toEqual([]);
}));
