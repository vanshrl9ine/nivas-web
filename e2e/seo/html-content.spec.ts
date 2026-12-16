import { check, expect, test } from "../fixtures/test";
import { noJsContext, type Snapshot } from "./lib/crawler";
import type { PageEntry } from "./lib/manifest";
import { collect, listingLinks, mentionsPrice, requireSome, sitePaths, TECH_NAMES } from "./lib/rules";

/**
 * Content without JavaScript (test-strategy §2.5 "Content without JS"; UAT-100…102, 116, 124):
 * server HTML with status 200, exactly one h1, the page's own text, crawlable
 * links, and no skeleton-only body. Every request is a raw GET, redirects not followed.
 */

const MIN_TEXT = 500;

/** The common rules for any indexable server page. */
async function basics(entry: PageEntry, snap: Snapshot): Promise<string[]> {
  const problems: string[] = [];
  if (snap.status !== 200) return [`${entry.path}: status ${snap.status} (want 200)`];
  if (!snap.contentType.includes("text/html")) problems.push(`${entry.path}: content-type ${snap.contentType}`);
  if (snap.h1s.length !== 1) problems.push(`${entry.path}: ${snap.h1s.length} <h1> (want exactly 1)`);
  if (snap.text.length < MIN_TEXT) problems.push(`${entry.path}: only ${snap.text.length} characters of server text (want > ${MIN_TEXT})`);
  return problems;
}

/** List pages link to at least min(10, total) listings in the server HTML. */
function listLinkProblems(entry: PageEntry, snap: Snapshot): string[] {
  const want = Math.min(10, entry.total ?? 0);
  const have = listingLinks(snap).organic.length;
  return have < want ? [`${entry.path}: ${have} listing links in server HTML (want ≥ ${want} of ${entry.total})`] : [];
}

test(...check("seo.content.home", "UAT-100 home is server-rendered with links to every city hub and to listings", async ({ crawler, manifest }) => {
  const snap = await crawler.snapshot("/");
  const problems = await basics(manifest.home, snap);
  const paths = new Set(sitePaths(snap));
  for (const city of manifest.cities) {
    if (!paths.has(city.path)) problems.push(`/: no <a href="${city.path}"> (city with ${city.total} listings)`);
  }
  if (!listingLinks(snap).organic.length) problems.push("/: no listing links in server HTML");
  expect(problems).toEqual([]);
}));

test(...check("seo.content.city", "UAT-101 city hubs are server-rendered: h1 with the city, listing links", async ({ crawler, manifest }) => {
  requireSome("city with listings", manifest.cities);
  const problems = await collect(manifest.cities, async (entry) => {
    const snap = await crawler.snapshot(entry.path);
    const found = await basics(entry, snap);
    if (snap.status !== 200) return found;
    if (!snap.h1s.some((h) => h.toLowerCase().includes(entry.city!.name.toLowerCase()))) {
      found.push(`${entry.path}: h1 "${snap.h1s[0] ?? ""}" does not name ${entry.city!.name}`);
    }
    // The hub's rails come from GET /home/{city} (featured, trending, recent; a takeover city shows its hero
    // and "Also available"), so its links are counted as FE1-05's acceptance does: ≥ 6 listing links,
    // promoted ones included, of which at least one organic.
    const links = listingLinks(snap);
    const distinct = new Set([...links.organic, ...links.promoted]).size;
    const want = Math.min(6, entry.total ?? 0);
    if (distinct < want) found.push(`${entry.path}: ${distinct} listing links in server HTML (want ≥ ${want} of ${entry.total})`);
    if (want > 0 && links.organic.length === 0) found.push(`${entry.path}: no organic listing link in server HTML`);
    return found;
  });
  expect(problems).toEqual([]);
}));

test(...check("seo.content.locality", "UAT-124 locality hubs are server-rendered: h1, listing links, link to the city", async ({ crawler, manifest }) => {
  requireSome("locality with ≥ 3 listings", manifest.localities);
  const problems = await collect(manifest.localities, async (entry) => {
    const snap = await crawler.snapshot(entry.path);
    const found = await basics(entry, snap);
    if (snap.status !== 200) return found;
    if (!snap.h1s.some((h) => h.toLowerCase().includes(entry.locality!.name.toLowerCase()))) {
      found.push(`${entry.path}: h1 "${snap.h1s[0] ?? ""}" does not name ${entry.locality!.name}`);
    }
    if (!sitePaths(snap).includes(`/city/${entry.city!.slug}`)) found.push(`${entry.path}: no link up to /city/${entry.city!.slug}`);
    return [...found, ...listLinkProblems(entry, snap)];
  });
  expect(problems).toEqual([]);
}));

test(...check("seo.content.landing", "UAT-116 facet landings are server-rendered: h1 names the facet and place, listing links", async ({ crawler, manifest }) => {
  requireSome("landing with ≥ 3 listings", manifest.landings);
  const problems = await collect(manifest.landings, async (entry) => {
    const snap = await crawler.snapshot(entry.path);
    const found = await basics(entry, snap);
    if (snap.status !== 200) return found;
    const h1 = (snap.h1s[0] ?? "").toLowerCase();
    const c = entry.criteria!;
    const place = (c.locality?.name ?? c.cityName).toLowerCase();
    const deal = c.listingType === "RENT" ? /\brent\b/ : /\b(sale|buy)\b/;
    if (!h1.includes(place) || !deal.test(h1)) found.push(`${entry.path}: h1 "${snap.h1s[0] ?? ""}" does not say ${c.listingType.toLowerCase()} in ${place}`);
    if (c.bedrooms && !h1.includes(`${c.bedrooms} bhk`)) found.push(`${entry.path}: h1 "${snap.h1s[0]}" does not say ${c.bedrooms} BHK`);
    return [...found, ...listLinkProblems(entry, snap)];
  });
  expect(problems).toEqual([]);
}));

test(...check("seo.content.listing", "UAT-102 listing pages are server-rendered: h1, price, locality, city, description", async ({ crawler, manifest }) => {
  requireSome("live listing", manifest.listings);
  const problems = await collect(manifest.listings, async (entry) => {
    const snap = await crawler.snapshot(entry.path);
    const found = await basics(entry, snap);
    if (snap.status !== 200) return found;
    const l = entry.listing!;
    if (!mentionsPrice(snap.text, l.price)) found.push(`${entry.path}: price ${l.price} is not in the server HTML`);
    if (!snap.text.includes(l.city.name)) found.push(`${entry.path}: city ${l.city.name} is not in the server HTML`);
    if (l.locality && !snap.text.includes(l.locality.name)) found.push(`${entry.path}: locality ${l.locality.name} is not in the server HTML`);
    const words = l.description.split(/\s+/).slice(0, 6).join(" ");
    if (words && !snap.text.includes(words)) found.push(`${entry.path}: the description ("${words}…") is not in the server HTML`);
    return found;
  });
  expect(problems).toEqual([]);
}));

test(...check("seo.content.no-js-render", "UAT-100…102 pages show their h1 and listings with JavaScript off", async ({ browser, crawler, manifest }) => {
  const entries = [manifest.home, manifest.cities[0], manifest.landings[0], manifest.listings[0]].filter(Boolean);
  const context = await noJsContext(browser);
  try {
    const page = await context.newPage();
    const problems = await collect(entries, async (entry) => {
      const snap = await crawler.snapshot(entry.path);
      const res = await page.goto(entry.path, { waitUntil: "domcontentloaded" });
      if (res?.status() !== 200) return `${entry.path}: status ${res?.status()} with JavaScript off`;
      const found: string[] = [];
      const h1 = page.locator("h1");
      if ((await h1.count()) !== 1 || !(await h1.first().isVisible())) found.push(`${entry.path}: no single visible h1 with JavaScript off`);
      else if (snap.h1s[0] && (await h1.first().innerText()).trim().replace(/\s+/g, " ") !== snap.h1s[0]) {
        found.push(`${entry.path}: rendered h1 differs from the server h1`);
      }
      if (entry.kind !== "listing") {
        const visibleLinks = await page.locator('a[href*="/properties/"]:visible').count();
        if (visibleLinks < Math.min(1, entry.total ?? 1)) found.push(`${entry.path}: no visible listing link with JavaScript off`);
      }
      return found;
    });
    expect(problems).toEqual([]);
  } finally {
    await context.close();
  }
}));

test(...check("seo.content.no-tech-names", "UAT-103 no technology names in titles, descriptions or page text", async ({ crawler, manifest }) => {
  const problems = await collect([...manifest.indexable, ...manifest.staticPages], async (entry) => {
    const snap = await crawler.snapshot(entry.path);
    if (snap.status !== 200) return null;
    for (const [where, value] of [["title", snap.title], ["description", snap.description], ["body", snap.text]] as const) {
      const hit = TECH_NAMES.exec(value);
      if (hit) return `${entry.path}: "${hit[0]}" in the ${where}`;
    }
    return null;
  });
  expect(problems).toEqual([]);
}));

test(...check("seo.content.static", "UAT-222, UAT-231 legal, safety and post-property pages are server-rendered", async ({ crawler, manifest }) => {
  const problems = await collect(manifest.staticPages, async (entry) => {
    const snap = await crawler.snapshot(entry.path);
    if (snap.status !== 200) return `${entry.path}: status ${snap.status} (want 200)`;
    const found: string[] = [];
    if (snap.h1s.length !== 1) found.push(`${entry.path}: ${snap.h1s.length} <h1> (want 1)`);
    if (snap.text.length < MIN_TEXT) found.push(`${entry.path}: only ${snap.text.length} characters of server text`);
    return found;
  });
  expect(problems).toEqual([]);
}));
