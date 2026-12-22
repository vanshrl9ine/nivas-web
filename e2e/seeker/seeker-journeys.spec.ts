import type { Locator, Page } from "@playwright/test";

import { BASE_URL } from "../env";
import { createRunListing, markerDigits } from "../fixtures/hostile";
import { clsFrom, recordLayoutShifts, takeShifts } from "../fixtures/layout-shift";
import { check, expect, test } from "../fixtures/test";
import { createRunAccount, dismissConsent, emailField } from "../fixtures/ui";

/**
 * Seeker journeys of QA2-J, the rest of the list:
 * - the mobile sticky contact bar and its actions (UAT-193, UAT-194);
 * - "Get alerts" from a landing (UAT-199);
 * - the no-results and few-results help (UAT-200);
 * - sharing a listing (UAT-206);
 * - "We're not in {City} yet" (UAT-209, web half: the alert on the first listing is qa1's);
 * - the locality at a glance against /search/stats (UAT-204);
 * - the trending threshold as the hub renders it, and crawler fetches counting no views (UAT-210 web).
 * Every write uses an account the run creates.
 */

/** The mock's fixed SMS code. */
const MOCK_OTP = "123456";

/** Fills the sign-in form the page was sent to and waits to leave /login. */
async function signInHere(page: Page, email: string, password: string): Promise<void> {
  await expect(page).toHaveURL(/\/login/);
  await dismissConsent(page);
  await emailField(page).fill(email);
  await page.getByLabel(/^password$/i).fill(password);
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await page.waitForURL((url) => url.pathname !== "/login");
}

/** The rendered height of each visible control, for the 44 px touch target rule. */
async function smallTargets(scope: Locator): Promise<string[]> {
  return scope.locator("button, a").evaluateAll((els) =>
    els
      .filter((el) => el.getClientRects().length > 0)
      .map((el) => ({ name: (el.getAttribute("aria-label") ?? el.textContent ?? "").trim(), r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.height < 44 || r.width < 44)
      .map(({ name, r }) => `"${name}" is ${Math.round(r.width)}×${Math.round(r.height)} px`),
  );
}

test(...check("seeker.sticky-bar", "UAT-193 at 390 px the sticky bar shows price, Show phone and Enquire on load, steps aside for the contact card, sits below the cookie banner, 44 px targets, CLS < 0.1", async ({ page, mock }) => {
  const { named } = await mock.fixtures();
  await recordLayoutShifts(page);
  await page.goto(`/properties/${named.liveRentOwnerPrivate.id}`);
  const bar = page.locator("[data-sticky-contact-bar]");
  await expect(bar).toHaveAttribute("data-sticky-contact-bar", "shown");
  const problems: string[] = [];
  const viewport = page.viewportSize()!;
  const box = await bar.boundingBox();
  if (!box || box.y < 0 || box.y + box.height > viewport.height + 1) problems.push(`bar not inside the viewport on load: ${JSON.stringify(box)}`);
  if (!/₹\s?[\d,]+/.test(await bar.innerText())) problems.push("no price on the bar");
  for (const name of [/^show phone$/i, /^enquire$/i]) {
    if (!(await bar.getByRole("button", { name }).isVisible().catch(() => false))) problems.push(`no ${name} button on the bar`);
  }
  problems.push(...(await smallTargets(bar)).map((s) => `bar target under 44 px: ${s}`));

  // The cookie banner, when it shows, sits above the bar rather than under it.
  const banner = page.getByText(/we use analytics cookies/i).first();
  if (await banner.isVisible().catch(() => false)) {
    const bannerBottom = await banner.evaluate((el) => {
      let e: Element | null = el;
      while (e && getComputedStyle(e).position !== "fixed") e = e.parentElement;
      return (e ?? el).getBoundingClientRect().bottom;
    });
    const barTop = (await bar.boundingBox())?.y ?? 0;
    if (bannerBottom > barTop + 1) problems.push(`the cookie banner (bottom ${Math.round(bannerBottom)}) overlaps the bar (top ${Math.round(barTop)})`);
  }
  await dismissConsent(page);

  await page.locator("#contact").scrollIntoViewIfNeeded();
  await expect(bar, "the bar hides while the contact card is on screen").toHaveAttribute("data-sticky-contact-bar", "hidden");
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(bar, "and comes back when it is not").toHaveAttribute("data-sticky-contact-bar", "shown");

  const { cls, worst } = clsFrom(await takeShifts(page));
  if (cls >= 0.1) problems.push(`CLS ${cls.toFixed(3)} (want < 0.1)${worst ? `; moved ${worst.sources.join(", ")}` : ""}`);
  expect(problems).toEqual([]);
}, { tag: "@mobile-only" }));

test(...check("seeker.sticky-bar-actions", "UAT-194 Show phone on the bar signs in, verifies and carries on to Call and WhatsApp; Enquire opens a bottom sheet; both report cta_location sticky_bar", async ({ page, mock, api, dataLayer }) => {
  const { named } = await mock.fixtures();
  const seeker = await createRunAccount(api, "SEEKER", "sticky-bar");
  const listingPath = `/properties/${named.liveRentOwnerPrivate.id}`;
  await page.goto(listingPath);
  await dismissConsent(page);
  const bar = page.locator("[data-sticky-contact-bar]");
  await bar.getByRole("button", { name: /^show phone$/i }).click();
  await signInHere(page, seeker.email, seeker.password);
  const back = new URL(page.url()).pathname;
  expect(back, "back on the same listing").toContain(named.liveRentOwnerPrivate.ref);

  // The reveal carries on in a bottom sheet: verify the seeker's own phone, then the number.
  const sheet = page.getByRole("dialog", { name: /contact the (owner|agent)/i });
  await expect(sheet).toBeVisible();
  await sheet.getByLabel(/your mobile number/i).fill(markerDigits());
  await sheet.getByRole("button", { name: /send code/i }).click();
  await sheet.getByLabel(/code/i).first().fill(MOCK_OTP);
  await sheet.getByRole("button", { name: /verify/i }).first().click();
  await expect(sheet.locator("[data-contact-action='call']").first()).toBeVisible();
  await expect(sheet.locator("[data-contact-action='whatsapp']").first()).toBeVisible();
  const reveals = await dataLayer.waitFor("contact_reveal");
  const problems: string[] = [];
  if (!reveals.some((e) => e.params.cta_location === "sticky_bar")) problems.push(`contact_reveal cta_location ${JSON.stringify(reveals.map((e) => e.params.cta_location))}`);
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  if (!(await bar.locator("[data-contact-action='call']").isVisible().catch(() => false))) problems.push("the bar does not offer Call after the reveal");

  await bar.getByRole("button", { name: /^enquire$/i }).click();
  const enquire = page.getByRole("dialog", { name: /send the (owner|agent) a message/i });
  await expect(enquire).toBeVisible();
  // A bottom sheet: once its slide-in settles, it ends at the bottom of the viewport.
  const viewport = page.viewportSize()!;
  const settled = await expect
    .poll(async () => {
      const b = await enquire.boundingBox();
      return b ? Math.round(b.y + b.height) : -1;
    }, { message: "the Enquire sheet's bottom edge" })
    .toBeLessThanOrEqual(viewport.height + 1)
    .then(() => true, () => false);
  const box = await enquire.boundingBox();
  if (!settled || !box || box.y + box.height < viewport.height - 2) problems.push(`the Enquire sheet is not a bottom sheet: ${JSON.stringify(box)}`);
  await enquire.getByLabel(/your name/i).fill("E2E Sticky");
  await enquire.getByLabel(/^email/i).fill(seeker.email);
  await enquire.getByLabel(/mobile|phone/i).first().fill(markerDigits());
  await enquire.getByRole("textbox", { name: /^message/i }).fill("Is it still available? (e2e sticky bar)");
  await enquire.getByRole("button", { name: /send|contact the (owner|agent)/i }).first().click();
  await expect(enquire.getByText(/^(enquiry sent|message added)$/i).first()).toBeVisible();
  const leads = await dataLayer.waitFor("generate_lead");
  if (!leads.some((e) => e.params.cta_location === "sticky_bar")) problems.push(`generate_lead cta_location ${JSON.stringify(leads.map((e) => e.params.cta_location))}`);
  expect(problems).toEqual([]);
}, { tag: "@mobile-only" }));

test(...check("seeker.sticky-bar-own-listing", "UAT-194 on the seller's own listing the bar says Manage and offers no Show phone or Enquire", async ({ page, api }) => {
  const owner = await createRunAccount(api, "OWNER", "sticky-own");
  const listing = await createRunListing(api, owner.token, "sticky bar own listing");
  await page.goto(`/login?next=${encodeURIComponent(listing.path)}`);
  await signInHere(page, owner.email, owner.password);
  const bar = page.locator("[data-sticky-contact-bar]");
  const manage = bar.getByRole("link", { name: /^manage$/i });
  await expect(manage).toBeVisible();
  expect(await manage.getAttribute("href")).toBe(`/dashboard/listings/${listing.id}`);
  await expect(bar.getByRole("button", { name: /show phone|enquire/i })).toHaveCount(0);
}, { tag: "@mobile-only" }));

test(...check("seeker.get-alerts-landing", "UAT-199 \"Get alerts\" on a landing sends an anonymous visitor to sign in and back to \"Alert saved\", with the page's facets and source landing", async ({ page, api, dataLayer }) => {
  const seeker = await createRunAccount(api, "SEEKER", "landing-alert");
  const landing = "/rent/flats-in-koramangala-bengaluru";
  await page.goto(landing);
  await dismissConsent(page);
  await page.getByRole("main").getByRole("button", { name: /^get alerts$/i }).first().click();
  await signInHere(page, seeker.email, seeker.password);
  expect(new URL(page.url()).pathname, "back on the landing").toBe(landing);
  await expect(page.getByRole("status").filter({ hasText: /alert saved/i }).first()).toBeVisible();

  const saved = await api.get<Array<{ criteria: Record<string, unknown>; alertFrequency: string }>>("/saved-searches", { bearer: seeker.token });
  expect(saved, "one saved search").toHaveLength(1);
  const c = saved[0].criteria;
  const problems: string[] = [];
  if (String(c.city ?? "").toLowerCase() !== "bengaluru") problems.push(`city ${JSON.stringify(c.city)}`);
  if (JSON.stringify(c.localitySlugs) !== JSON.stringify(["bengaluru-koramangala"])) problems.push(`localitySlugs ${JSON.stringify(c.localitySlugs)}`);
  if (c.listingType !== "RENT") problems.push(`listingType ${JSON.stringify(c.listingType)}`);
  if (!Array.isArray(c.propertyTypes) || !c.propertyTypes.includes("APARTMENT")) problems.push(`propertyTypes ${JSON.stringify(c.propertyTypes)} (flats)`);
  const events = await dataLayer.waitFor("saved_search_created");
  if (!events.some((e) => e.params.source === "landing")) problems.push(`saved_search_created source ${JSON.stringify(events.map((e) => e.params.source))}`);
  expect(problems).toEqual([]);
}));

/** The help section's chips as {label, count, href, rel}. */
async function helpChips(page: Page): Promise<Array<{ label: string; count: number; href: string; rel: string | null }>> {
  const help = page.locator("section[aria-labelledby='no-results-help']");
  await help.waitFor();
  return help.locator("li a").evaluateAll((links) =>
    links.map((a) => {
      const spans = [...a.querySelectorAll("span")];
      return {
        label: (spans[0]?.textContent ?? "").trim(),
        count: Number((spans[1]?.textContent ?? "").replace(/\D/g, "")),
        href: a.getAttribute("href") ?? "",
        rel: a.getAttribute("rel"),
      };
    }),
  );
}

/** The result count /search shows ("12 listings"). */
async function shownCount(page: Page): Promise<number | null> {
  const text = await page.locator("main").innerText();
  const m = /(?:^|\D)(\d[\d,]*)\s*(?:listings?|homes?|results?)\b/i.exec(text);
  return m ? Number(m[1].replace(/,/g, "")) : null;
}

test(...check("seeker.no-results-help", "UAT-200 no and few results: chips with counts that match after a click, Widen budget +20 %, nearby localities, nofollow chips to /search on landings", async ({ page, api, request }) => {
  const problems: string[] = [];
  type Relax = { total: number; removeFilters: Array<{ label: string; count: number }>; widenBudget: { maxPrice: number; count: number } | null;
    nearbyLocalities: Array<{ name: string; count: number }> };

  // A search with no results and a budget.
  const query = "city=bengaluru&listingType=RENT&bedrooms=3&maxPrice=60000";
  const relax = await api.get<Relax>(`/search/relaxations?${query}`);
  expect(relax.total, "the fixture search has no results").toBe(0);
  await page.goto(`/search?${query}`);
  await dismissConsent(page);
  await expect(page.getByRole("heading", { name: /nothing matches yet/i })).toBeVisible();
  const chips = await helpChips(page);
  for (const f of relax.removeFilters) {
    const chip = chips.find((c) => c.label === `Without ${f.label}`);
    if (!chip) problems.push(`no "Without ${f.label}" chip`);
    else if (chip.count !== f.count) problems.push(`"Without ${f.label}" says ${chip.count}, the API ${f.count}`);
  }
  const widen = chips.find((c) => /^widen budget to/i.test(c.label));
  const wider = Math.round(60000 * 1.2);
  if (!relax.widenBudget) problems.push("the API offers no wider budget for the fixture search");
  else if (!widen) problems.push("no Widen budget chip");
  else {
    if (Number(widen.label.replace(/\D/g, "")) !== wider) problems.push(`"${widen.label}" is not +20 % (₹${wider.toLocaleString("en-IN")})`);
    await page.locator("section[aria-labelledby='no-results-help'] li a").filter({ hasText: /widen budget/i }).click();
    await expect(page).toHaveURL(new RegExp(`maxPrice=${wider}`));
    await expect.poll(() => shownCount(page), { message: "the count after Widen budget" }).toBe(widen.count);
  }

  // One locality with nothing: nearby localities with their counts.
  const local = "city=bengaluru&listingType=RENT&localitySlugs=bengaluru-hebbal&bedrooms=3";
  const nearby = await api.get<Relax>(`/search/relaxations?${local}`);
  await page.goto(`/search?${local}`);
  const localChips = await helpChips(page);
  if (!nearby.nearbyLocalities.length) problems.push("the API lists no nearby localities for Hebbal");
  for (const n of nearby.nearbyLocalities) {
    const chip = localChips.find((c) => c.label === n.name);
    if (!chip) problems.push(`no "${n.name}" chip`);
    else if (chip.count !== n.count) problems.push(`"${n.name}" says ${chip.count}, the API ${n.count}`);
  }

  // A landing with few results: the chips are nofollow links to /search, in the server HTML.
  const res = await request.get(`${BASE_URL}/rent/flats-in-hebbal-bengaluru`);
  const html = await res.text();
  const section = /<section[^>]*aria-labelledby="no-results-help"[\s\S]*?<\/section>/.exec(html)?.[0] ?? "";
  if (!/only a few homes match/i.test(section)) problems.push("the Hebbal landing has no few-results help in its HTML");
  const anchors = [...section.matchAll(/<a\b[^>]*>/g)].map((m) => m[0]);
  if (!anchors.length) problems.push("the Hebbal landing help has no chips");
  for (const a of anchors) {
    if (!/\brel="nofollow"/.test(a) || !/href="\/search\?/.test(a)) problems.push(`landing chip is not <a rel="nofollow" href="/search?…">: ${a}`);
  }
  expect(problems).toEqual([]);
}));

test(...check("seeker.share", "UAT-206 Copy link, WhatsApp and email share the canonical URL plus utm_source=share&utm_medium={channel}; the shared URL is canonical without UTMs; share events", async ({ page, context, mock, request, dataLayer }) => {
  const { named } = await mock.fixtures();
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE_URL });
  await page.goto(`/properties/${named.liveRentOwnerPrivate.id}`);
  await dismissConsent(page);
  const canonical = (await page.locator("link[rel='canonical']").getAttribute("href")) ?? "";
  expect(canonical, "the listing page has a canonical URL").toMatch(/^https?:\/\//);
  const problems: string[] = [];
  const share = page.getByRole("button", { name: /^share$/i }).filter({ visible: true }).first();

  await share.click();
  await page.getByRole("menuitem", { name: /copy link/i }).click();
  await expect(page.getByText(/link copied/i).first()).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  const want = (medium: string) => {
    const u = new URL(canonical);
    u.searchParams.set("utm_source", "share");
    u.searchParams.set("utm_medium", medium);
    return u.toString();
  };
  if (copied !== want("copy")) problems.push(`copied "${copied}", want "${want("copy")}"`);

  // Opening the shared URL: still canonical to the page, with no UTMs.
  const opened = new URL(copied);
  const res = await request.get(`${BASE_URL}${opened.pathname}${opened.search}`);
  const tag = /<link[^>]+rel="canonical"[^>]*>/.exec(await res.text())?.[0] ?? "";
  if (!tag.includes(`href="${canonical}"`)) problems.push(`the shared URL's canonical tag is ${tag || "missing"} (want ${canonical})`);

  await page.keyboard.press("Escape");
  await share.click();
  const whatsapp = page.getByRole("menuitem", { name: /whatsapp/i });
  const email = page.getByRole("menuitem", { name: /email/i });
  const decode = (href: string | null) => decodeURIComponent(href ?? "");
  if (!decode(await whatsapp.getAttribute("href")).includes(want("whatsapp"))) problems.push(`WhatsApp link ${await whatsapp.getAttribute("href")}`);
  if (!decode(await email.getAttribute("href")).includes(want("email"))) problems.push(`email link ${await email.getAttribute("href")}`);
  await context.route(/^https:\/\/(api\.)?wa\.me\//, (route) => route.fulfill({ status: 200, contentType: "text/plain", body: "e2e" }));
  const [popup] = await Promise.all([context.waitForEvent("page"), whatsapp.click()]);
  await popup.close();
  await context.unroute(/^https:\/\/(api\.)?wa\.me\//);

  const events = await dataLayer.waitFor("share", { count: 2 });
  for (const method of ["copy", "whatsapp"]) {
    const e = events.find((x) => x.params.method === method);
    if (!e) problems.push(`no share event with method ${method}`);
    else if (e.params.content_type !== "listing" || e.params.item_id !== named.liveRentOwnerPrivate.id) problems.push(`share ${method}: ${JSON.stringify(e.params)}`);
  }
  expect(problems).toEqual([]);
}));

test(...check("seeker.share-native", "UAT-206 at 390 px Share opens the Web Share sheet with utm_medium=web_share and reports it", async ({ page, mock, dataLayer }) => {
  const { named } = await mock.fixtures();
  await page.addInitScript(() => {
    const shared: unknown[] = [];
    Object.defineProperty(window, "__e2eShared", { value: shared });
    Object.defineProperty(navigator, "share", { value: async (data: unknown) => { shared.push(data); }, configurable: true });
  });
  await page.goto(`/properties/${named.liveRentOwnerPrivate.id}`);
  await dismissConsent(page);
  const canonical = (await page.locator("link[rel='canonical']").getAttribute("href")) ?? "";
  // The button is in the server's HTML: a tap before React attaches does nothing, so tap until one shares.
  await expect(async () => {
    await page.getByRole("button", { name: /^share$/i }).filter({ visible: true }).first().click();
    expect(await page.evaluate(() => (window as unknown as { __e2eShared: unknown[] }).__e2eShared.length)).toBeGreaterThan(0);
  }).toPass();
  const data = (await page.evaluate(() => (window as unknown as { __e2eShared: Array<{ url?: string }> }).__e2eShared[0])) ?? {};
  const u = new URL(canonical);
  u.searchParams.set("utm_source", "share");
  u.searchParams.set("utm_medium", "web_share");
  expect(data.url).toBe(u.toString());
  const events = await dataLayer.waitFor("share");
  expect(events.map((e) => e.params.method)).toContain("web_share");
}, { tag: "@mobile-only" }));

test(...check("seeker.not-yet-city", "UAT-209 a registry city with no homes: 200, noindex,follow, \"We're not in Jaipur yet\", launch-city links, not in the sitemap; Get notified saves a daily search; an unknown city is 404", async ({ page, api, request, dataLayer }) => {
  const problems: string[] = [];
  const res = await request.get(`${BASE_URL}/city/jaipur`, { maxRedirects: 0 });
  if (res.status() !== 200) problems.push(`/city/jaipur answers ${res.status()}`);
  const html = await res.text();
  const robots = /<meta[^>]+name="robots"[^>]+content="([^"]*)"/.exec(html)?.[1] ?? "";
  if (!/noindex/.test(robots) || !/(^|,\s*)follow/.test(robots)) problems.push(`robots "${robots}" (want noindex, follow)`);
  if ((await request.get(`${BASE_URL}/city/atlantis`, { maxRedirects: 0 })).status() !== 404) problems.push("/city/atlantis is not 404");

  // Not in any sitemap.
  const index = await (await request.get(`${BASE_URL}/sitemap.xml`)).text();
  for (const loc of [...index.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])) {
    const child = await (await request.get(`${BASE_URL}${new URL(loc).pathname}`)).text();
    if (child.includes("/city/jaipur<") || child.includes("/city/jaipur/")) problems.push(`${new URL(loc).pathname} lists Jaipur`);
  }

  const seeker = await createRunAccount(api, "SEEKER", "waitlist");
  await page.goto("/city/jaipur");
  await dismissConsent(page);
  await expect(page.getByRole("heading", { name: /we['’]re not in jaipur yet/i })).toBeVisible();
  const launch = await page.getByRole("navigation", { name: /cities on nivas/i }).getByRole("link").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  if (!launch.length || !launch.every((h) => /^\/city\/[a-z-]+$/.test(h ?? "")) || launch.includes("/city/jaipur")) problems.push(`launch-city links ${JSON.stringify(launch)}`);
  await page.getByRole("button", { name: /^get notified$/i }).click();
  await signInHere(page, seeker.email, seeker.password);
  expect(new URL(page.url()).pathname).toBe("/city/jaipur");
  await expect(page.getByRole("status").filter({ hasText: /alert saved/i }).first()).toBeVisible();
  const saved = await api.get<Array<{ criteria: Record<string, unknown>; alertFrequency: string }>>("/saved-searches", { bearer: seeker.token });
  if (saved.length !== 1 || String(saved[0].criteria.city).toLowerCase() !== "jaipur" || saved[0].alertFrequency !== "DAILY") {
    problems.push(`saved searches ${JSON.stringify(saved)} (want one DAILY search for Jaipur)`);
  }
  const events = await dataLayer.waitFor("saved_search_created");
  if (!events.some((e) => e.params.source === "city_waitlist")) problems.push(`saved_search_created source ${JSON.stringify(events.map((e) => e.params.source))}`);
  expect(problems).toEqual([]);
}));

test(...check("seeker.locality-glance", "UAT-204 \"Koramangala at a glance\" in the server HTML equals /search/stats: live counts, median rent only for BHKs with 3+, type mix, the as-of date, no ratings; nearby localities with counts", async ({ api, request }) => {
  type Stats = { asOf: string; live: { rent: number; sale: number }; medianRentByBhk: Array<{ bedrooms: number; median: number; count: number }>;
    typeMix: Array<{ propertyType: string; count: number }> };
  const stats = await api.get<Stats>("/search/stats", { params: { citySlug: "bengaluru", localitySlug: "bengaluru-koramangala" } });
  const html = await (await request.get(`${BASE_URL}/city/bengaluru/koramangala`)).text();
  const section = /<section[^>]*aria-labelledby="at-a-glance"[\s\S]*?<\/section>/.exec(html)?.[0] ?? "";
  expect(section, "an at-a-glance section in the server HTML").not.toBe("");
  const text = (s: string) => s.replace(/<!--.*?-->/g, "").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").trim();
  const rows = new Map([...section.matchAll(/<dt[^>]*>([\s\S]*?)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/g)].map((m) => [text(m[1]), text(m[2])]));
  const digits = (s: string | undefined) => (s ?? "").replace(/\D/g, "");
  const problems: string[] = [];
  if (digits(rows.get("Homes for rent")) !== String(stats.live.rent)) problems.push(`Homes for rent "${rows.get("Homes for rent")}" (API ${stats.live.rent})`);
  if (digits(rows.get("Homes for sale")) !== String(stats.live.sale)) problems.push(`Homes for sale "${rows.get("Homes for sale")}" (API ${stats.live.sale})`);
  for (const m of stats.medianRentByBhk) {
    const label = `Median rent, ${m.bedrooms === 0 ? "studio" : `${m.bedrooms} BHK`}`;
    const row = rows.get(label);
    if (m.count >= 3 && !(row ?? "").replace(/,/g, "").includes(String(m.median))) problems.push(`${label}: "${row ?? "missing"}" (API ${m.median} from ${m.count})`);
    if (m.count < 3 && row !== undefined) problems.push(`${label} shown from only ${m.count} listings`);
  }
  for (const t of stats.typeMix) {
    if (!new RegExp(`\\b${t.count}\\b`).test(rows.get("Property types") ?? "")) problems.push(`Property types "${rows.get("Property types")}" misses ${t.propertyType} ${t.count}`);
  }
  const asOf = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${stats.asOf}T00:00:00Z`));
  if (!text(section).includes(`as of ${asOf}`)) problems.push(`no "as of ${asOf}" in the section`);
  if (/rating|review|★/i.test(text(section))) problems.push("the glance shows ratings or reviews");
  // Nearby localities with live homes, each linked with its count (the API's liveListings).
  const nearbyApi = await api.get<Array<{ urlSlug: string; name: string; liveListings: number }>>("/search/nearby-localities", {
    params: { localitySlug: "bengaluru-koramangala", size: 6 },
  });
  const nearby = /<nav[^>]*aria-labelledby="nearby-localities"[\s\S]*?<\/nav>/.exec(html)?.[0] ?? "";
  const nearbyLinks = [...nearby.matchAll(/<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => ({ href: m[1], label: text(m[2]) }));
  for (const n of nearbyApi.filter((x) => x.liveListings > 0)) {
    const link = nearbyLinks.find((l) => l.href === `/city/bengaluru/${n.urlSlug}`);
    if (!link) problems.push(`no nearby link to ${n.name}`);
    else if (!new RegExp(`\\b${n.liveListings} homes?\\b`).test(link.label)) problems.push(`nearby ${n.name}: "${link.label}" (API ${n.liveListings})`);
  }
  if (nearbyLinks.some((l) => nearbyApi.some((n) => n.liveListings === 0 && l.href.endsWith(`/${n.urlSlug}`)))) problems.push("a nearby locality with no homes is linked");
  expect(problems).toEqual([]);
}));

test(...check("seeker.trending-threshold", "UAT-210 a city hub shows \"Trending\" only when the API has a trending rail, else \"Recently listed\"; crawler fetches do not change view counts", async ({ api, request, browser, mock }) => {
  type Home = { sections: Array<{ id: string; title: string; listings: unknown[] }> };
  const problems: string[] = [];
  for (const city of ["bengaluru", "chennai"]) {
    const home = await api.get<Home>(`/home/${city}`);
    const html = await (await request.get(`${BASE_URL}/city/${city}`)).text();
    const apiTrending = home.sections.some((s) => s.id === "trending" && s.listings.length > 0);
    const pageTrending = /<h2[^>]*>\s*Trending in /.test(html);
    if (apiTrending !== pageTrending) problems.push(`/city/${city}: Trending heading ${pageTrending}, API trending rail ${apiTrending}`);
    if (!apiTrending && !/<h2[^>]*>\s*Recently listed in /.test(html)) problems.push(`/city/${city}: no "Recently listed" heading in place of Trending`);
  }

  // Crawlers: 30 server fetches with a Googlebot user agent, then a Googlebot browser visit, count no views.
  const { named } = await mock.fixtures();
  const listing = named.liveRentOwnerPrivate;
  const views = async () => (await api.get<{ viewCount: number }>(`/properties/${listing.id}`)).viewCount;
  const before = await views();
  const googlebot = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
  for (let i = 0; i < 30; i++) await request.get(`${BASE_URL}${listing.path}`, { headers: { "User-Agent": googlebot } });
  const context = await browser.newContext({ userAgent: googlebot });
  await context.route(/googletagmanager\.com|google-analytics\.com/, (route) => route.abort());
  const page = await context.newPage();
  await page.goto(`${BASE_URL}${listing.path}`);
  await page.waitForLoadState("networkidle");
  await context.close();
  const after = await views();
  if (after !== before) problems.push(`view count went from ${before} to ${after} after crawler fetches`);
  expect(problems).toEqual([]);
}));
