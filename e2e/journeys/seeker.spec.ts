import { check, expect, test } from "../fixtures/test";
import { dismissConsent, organicListingLinks, parseRupees, personalDataOnPage, refOf } from "../fixtures/ui";
import { runEmail, runTitle } from "../fixtures/run";

/**
 * Seeker journeys (QA2-D, test-strategy §2.4 `seeker.spec.ts`): home → city →
 * search facets → detail → anonymous enquiry. Setup reads the API; every
 * assertion is on what the website shows.
 */

interface SearchPage {
  results: { content: Array<{ id: string; ref: string; title: string; price: number }>; totalElements: number; size: number };
}

test(...check("journey.seeker.home", "UAT-001 home: search box, a tile for every city, recent listings, \"Post property — free\"", async ({ page, api }) => {
  const cities = await api.get<Array<{ slug: string; name: string; active?: boolean }>>("/places/cities");
  await page.goto("/");
  await dismissConsent(page);
  // The page may fill in after hydration: wait for the city tiles before reading it.
  await page.locator("main a[href^='/city/']").first().waitFor();
  const problems: string[] = [];
  if (!(await page.getByRole("searchbox").or(page.getByRole("textbox")).first().isVisible())) problems.push("no search box");
  const tiles = await page.locator("main a[href^='/city/']").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  for (const city of cities.filter((c) => c.active !== false)) {
    if (!tiles.includes(`/city/${city.slug}`)) problems.push(`no tile linking to /city/${city.slug}`);
  }
  if (!(await page.getByText(/recently listed|new listings|latest homes/i).first().isVisible().catch(() => false))) {
    problems.push('no "Recently listed" section');
  }
  await expect.poll(async () => (await organicListingLinks(page)).length, { message: "listing cards on /" }).toBeGreaterThan(0);
  const post = page.locator("header").getByRole("link", { name: /post property.*free/i });
  if (!(await post.first().isVisible().catch(() => false))) problems.push('no "Post property — free" in the header');
  expect(problems).toEqual([]);
}));

test(...check("journey.seeker.city", "UAT-002, UAT-003 city tile → city page with cards; the switcher goes to another city", async ({ page }) => {
  await page.goto("/");
  await dismissConsent(page);
  await page.locator("main a[href='/city/bengaluru']").first().click();
  await expect(page).toHaveURL(/\/city\/bengaluru$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Bengaluru");
  await expect.poll(async () => (await organicListingLinks(page)).length, { message: "listing cards on /city/bengaluru" }).toBeGreaterThan(0);
  await page.getByRole("link", { name: /^pune$/i }).first().click();
  await expect(page).toHaveURL(/\/city\/pune$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Pune");
}));

test(...check("journey.seeker.facets", "UAT-004 Rent then 2 BHK: the URL gains the filters and the cards match the API", async ({ page, api }) => {
  await page.goto("/search?city=bengaluru");
  await dismissConsent(page);
  await page.getByRole("button", { name: /^rent$/i }).first().click();
  await expect(page).toHaveURL(/listingType=RENT/);
  await page.getByRole("button", { name: /^2 BHK/ }).first().click();
  await expect(page).toHaveURL(/bedrooms=2/);
  const expected = await api.get<SearchPage>("/search", { params: { city: "bengaluru", listingType: "RENT", bedrooms: 2 } });
  const want = Math.min(expected.results.totalElements, expected.results.size);
  await expect.poll(async () => (await organicListingLinks(page)).length, { message: "organic cards" }).toBe(want);
  // Cards show the generated headline, never the seller's title (DEC-52-fe1 b): match by ref.
  const refs = (await organicListingLinks(page)).map((c) => refOf(c.href));
  const problems = expected.results.content
    .filter((l) => !refs.includes(l.ref))
    .map((l) => `${l.ref} ("${l.title}") from the API is not on the page`);
  expect(problems).toEqual([]);
}));

test(...check("journey.seeker.studio", "UAT-007 Studio: bedrooms=0 in the URL and studios shown", async ({ page }) => {
  await page.goto("/search?city=bengaluru");
  await dismissConsent(page);
  await page.getByRole("button", { name: /^studio/i }).first().click();
  await expect(page).toHaveURL(/bedrooms=0/);
  await expect.poll(async () => (await organicListingLinks(page)).some((c) => /studio/i.test(c.text))).toBe(true);
}));

test(...check("journey.seeker.sort", "UAT-008 sort by price, low to high: prices never go down", async ({ page }) => {
  await page.goto("/search?city=bengaluru&listingType=RENT");
  await dismissConsent(page);
  const sort = page.getByRole("combobox").filter({ hasText: /newest|price|relevan|sort/i }).first();
  await sort.click();
  await page.getByRole("option", { name: /price.*low.*high/i }).click();
  await expect(page).toHaveURL(/sort=PRICE_ASC/i);
  await expect.poll(async () => {
    const prices = (await organicListingLinks(page)).map((c) => parseRupees(c.text));
    return prices.length > 1 && prices.every((p, i) => p !== null && (i === 0 || p >= (prices[i - 1] ?? 0)));
  }, { message: "card prices are non-decreasing" }).toBe(true);
}));

test(...check("journey.seeker.empty", "UAT-017 no results: a clear message and a way to widen the search", async ({ page }) => {
  await page.goto("/search?city=bengaluru&minPrice=999999999");
  await dismissConsent(page);
  await expect(page.getByText(/no (listings|homes) match/i).first()).toBeVisible();
  await expect(
    page.getByRole("button", { name: /clear|widen|remove|reset/i }).or(page.getByRole("link", { name: /clear|widen|remove|reset|see all/i })).first(),
  ).toBeVisible();
}));

test(...check("journey.seeker.detail", "UAT-010 listing detail: title h1, price, specs, photos, contact card", async ({ page, mock }) => {
  const { named } = await mock.fixtures();
  const listing = named.liveRentOwnerPrivate;
  await page.goto(`/properties/${listing.id}`);
  await dismissConsent(page);
  const problems: string[] = [];
  const h1 = (await page.getByRole("heading", { level: 1 }).first().textContent())?.trim() ?? "";
  if (!h1) problems.push("no h1");
  if (!(await page.getByText(/₹\s?[\d,.]+/).first().isVisible().catch(() => false))) problems.push("no price");
  if (!(await page.getByText(/\bBHK\b|bedroom/i).first().isVisible().catch(() => false))) problems.push("no specs");
  if ((await page.locator("main img").count()) === 0) problems.push("no photos");
  if (!(await page.getByText(/contact the (owner|agent)/i).first().isVisible().catch(() => false))) problems.push("no contact card");
  expect(problems).toEqual([]);
}));

test(...check("journey.seeker.enquiry", "UAT-014, UAT-015 anonymous enquiry: a bad phone is refused, a good one is sent and reaches the seller", async ({ page, mock, api }) => {
  const { named } = await mock.fixtures();
  const listing = named.liveRentOwnerPrivate;
  const since = new Date().toISOString();
  await page.goto(`/properties/${listing.id}`);
  await dismissConsent(page);
  const name = runTitle("enquirer");
  const email = runEmail("enquirer");
  const mobile = `98${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
  // The enquiry form (FE2-03): its submit button reads "Contact the owner/agent" (older builds: "Send enquiry").
  const form = page.getByRole("form", { name: /message|enquir/i }).first();
  const send = form.getByRole("button", { name: /send|contact the (owner|agent)/i }).first();
  await page.getByLabel(/your name|^name$/i).fill(name);
  await page.getByLabel(/^email/i).fill(email);
  const phone = page.getByLabel(/phone|mobile/i).first();
  await phone.fill("12345");
  await page.getByRole("textbox", { name: /^message/i }).fill(`${name}: is it still available?`);
  await send.click();
  // A readable message: the form's own error text, or the browser's validation message on the field.
  await expect.poll(async () => {
    const native = await phone.evaluate((el) => ((el as HTMLInputElement).validity.valid ? "" : (el as HTMLInputElement).validationMessage));
    const shown = await page.getByText(/valid|10[- ]digit|mobile number/i).first().isVisible().catch(() => false);
    return Boolean(native) || shown;
  }, { message: "a readable phone error" }).toBe(true);
  expect(await mock.recorded("lead", since), "no lead from the refused form").toEqual([]);

  await phone.fill(mobile);
  await send.click();
  await expect(page.getByText(/enquiry sent/i).first()).toBeVisible();
  const leads = await mock.recorded<{ listingId?: string; propertyId?: string }>("lead", since);
  expect(leads.length, "one lead recorded").toBe(1);
  // The seller sees it in the CRM (UAT-045).
  const crm = JSON.stringify(await api.get("/leads", { as: "owner", params: { size: 50 } }));
  expect(crm, "the enquiry is in the seller's leads").toContain(name);
  const leaked = (await personalDataOnPage(page)).filter((f) => !f.includes(mobile) && !f.includes(email));
  expect(leaked, "no seller phone or email on the page after the enquiry").toEqual([]);
}));

test(...check("journey.seeker.pagination", "UAT-009 Next shows the second page (page= in the URL, other cards); Back returns to the first", async ({ page, api }) => {
  // Other workers' owner journeys post and close Hyderabad homes, which shifts the pages. Each look is
  // compared with the API's Hyderabad set before and after it; a look that overlapped a change there is
  // taken again (at most three), and only a look with no change between the two counts.
  const snapshot = async () => (await api.get<SearchPage>("/search", { params: { city: "hyderabad", size: 100 } })).results.content.map((l) => l.id).sort().join(",");
  for (let look = 1; ; look += 1) {
    const before = await snapshot();
    try {
      const total = before.split(",").length;
      await page.goto("/search?city=hyderabad");
      await dismissConsent(page);
      await page.locator("main a[href*='/properties/']").first().waitFor();
      await expect.poll(async () => (await organicListingLinks(page)).length, { message: "a full first page" }).toBeGreaterThan(0);
      const pageOne = (await organicListingLinks(page)).map((c) => c.href);
      expect(total, `the mock has more Hyderabad listings (${total}) than one page shows (${pageOne.length})`).toBeGreaterThan(pageOne.length);
      await page.getByRole("link", { name: /^next/i }).or(page.getByRole("button", { name: /^next/i })).first().click();
      await expect(page).toHaveURL(/[?&]page=\d+/);
      await expect.poll(async () => (await organicListingLinks(page))[0]?.href, { message: "a different first card" }).not.toBe(pageOne[0]);
      const pageTwo = (await organicListingLinks(page)).map((c) => c.href);
      expect(pageTwo.length, "the next results").toBe(Math.min(total - pageOne.length, pageOne.length));
      expect(pageTwo.filter((href) => pageOne.includes(href)), "no card on both pages").toEqual([]);
      await page.goBack();
      await expect.poll(async () => (await organicListingLinks(page))[0]?.href, { message: "Back shows page one again" }).toBe(pageOne[0]);
      if ((await snapshot()) !== before) throw new Error("Hyderabad listings changed during the look");
      break;
    } catch (error) {
      if (look >= 3 || (await snapshot()) === before) throw error;
    }
  }
}));
