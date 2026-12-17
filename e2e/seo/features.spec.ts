import { BASE_URL, SITE_URL } from "../env";
import { check, expect, test } from "../fixtures/test";
import type { Crawler, Snapshot } from "./lib/crawler";
import { pathOf } from "./lib/crawler";
import { imageInfo } from "./lib/images";
import { listingPathOf, organicSearch, searchParams, type PageEntry } from "./lib/manifest";
import {
  canonicalProblems,
  collect,
  expectedCanonical,
  jsonLdNodes,
  listingLinks,
  nodesOfType,
  requireSome,
  robots,
  sitePaths,
  typesOf,
} from "./lib/rules";

/**
 * Round-2 SEO additions (QA2-C amended): by-owner and commercial landings,
 * /safety, /post-property, the /r/ click redirect, OG images, FAQPage equal to
 * the visible text, and promoted cards kept out of organic SEO signals
 * (UAT-146 T-04, UAT-203, UAT-205, UAT-207, UAT-222, UAT-231, F-44).
 */

const norm = (s: string) => s.replace(/\s+/g, " ").trim();

/** FAQPage questions and answers that do not appear verbatim in the visible text. */
function faqProblems(path: string, snap: Snapshot): { count: number; problems: string[] } {
  const faq = nodesOfType(snap, "FAQPage");
  if (faq.length !== 1) return { count: 0, problems: [`${path}: ${faq.length} FAQPage nodes (want 1)`] };
  const items = (faq[0].mainEntity as Array<{ name?: string; acceptedAnswer?: { text?: string } }>) ?? [];
  const text = norm(snap.text);
  const problems: string[] = [];
  for (const q of items) {
    const answer = norm((q.acceptedAnswer?.text ?? "").replace(/<[^>]+>/g, " "));
    if (!q.name || !text.includes(norm(q.name))) problems.push(`${path}: FAQ question "${q.name}" is not visible on the page`);
    if (!answer || !text.includes(answer)) problems.push(`${path}: FAQ answer "${answer.slice(0, 60)}…" is not the visible text`);
  }
  return { count: items.length, problems };
}

async function indexablePageProblems(snap: Snapshot, path: string): Promise<string[]> {
  if (snap.status !== 200) return [`${path}: status ${snap.status} (want 200)`];
  const found = canonicalProblems(snap, expectedCanonical(path));
  if (robots(snap).noindex) found.push(`${path}: noindex`);
  if (!nodesOfType(snap, "BreadcrumbList").length) found.push(`${path}: no BreadcrumbList`);
  return found;
}

test(...check("seo.by-owner", "UAT-203 by-owner landings: only owner listings, indexable at ≥ 3, linked from the normal landing", async ({ crawler, manifest, api }) => {
  requireSome("by-owner landing", manifest.byOwnerLandings);
  const problems = await collect(manifest.byOwnerLandings, async (entry) => {
    const snap = await crawler.snapshot(entry.path);
    if (snap.status !== 200) return `${entry.path}: status ${snap.status} (want 200)`;
    const found: string[] = [];
    if (entry.index) found.push(...(await indexablePageProblems(snap, entry.path)));
    else if (!robots(snap).noindex) found.push(`${entry.path}: ${entry.total} owner listings but indexable (want noindex, follow)`);
    const owners = await organicSearch(api, searchParams(entry.criteria!, 100));
    const ownerPaths = new Set(owners.results.content.map((l) => listingPathOf(l)));
    const links = listingLinks(snap);
    for (const path of [...links.organic, ...links.promoted]) {
      if (!ownerPaths.has(path)) found.push(`${entry.path}: links ${path}, which is not an owner listing here`);
    }
    const upper = entry.path.replace("by-owner", "by-OWNER");
    const up = await crawler.get(upper);
    if (![301, 308].includes(up.status) || pathOf(up.location ?? "") !== entry.path) found.push(`${upper}: ${up.status} (want 301 → ${entry.path})`);
    const plainPath = entry.path.replace(/-by-owner$/, "");
    const plainSnap = await crawler.snapshot(plainPath);
    if (plainSnap.status === 200 && entry.index && !sitePaths(plainSnap).includes(entry.path)) {
      found.push(`${plainPath}: no link to ${entry.path} ("Only owner listings")`);
    }
    return found;
  });
  expect(problems).toEqual([]);
}));

test(...check("seo.commercial-landings", "F-44 office and shop landings follow the landing rules; no by-owner variant", async ({ crawler, manifest }) => {
  requireSome("commercial landing", manifest.commercialLandings);
  const problems = await collect(manifest.commercialLandings, async (entry) => {
    const snap = await crawler.snapshot(entry.path);
    if (snap.status !== 200) return `${entry.path}: status ${snap.status} (want 200)`;
    const r = robots(snap);
    const found = entry.index ? await indexablePageProblems(snap, entry.path) : r.noindex && !r.nofollow ? [] : [`${entry.path}: robots "${r.raw}" with ${entry.total} listings (want noindex, follow)`];
    const owner = await crawler.get(`${entry.path}-by-owner`);
    if (owner.status !== 404) found.push(`${entry.path}-by-owner: status ${owner.status} (want 404)`);
    return found;
  });
  expect(problems).toEqual([]);
}));

test(...check("seo.safety", "UAT-222 /safety: 200, self-canonical, BreadcrumbList, linked from the footer", async ({ crawler }) => {
  const snap = await crawler.snapshot("/safety");
  const problems = await indexablePageProblems(snap, "/safety");
  const home = await crawler.snapshot("/");
  if (!home.anchors.some((a) => a.inFooter && pathOf(a.href) === "/safety")) problems.push("/: no footer link to /safety");
  expect(problems).toEqual([]);
}));

test(...check("seo.post-property", "UAT-231 /post-property: 200, self-canonical, BreadcrumbList, FAQPage equal to the visible FAQ, footer link", async ({ crawler }) => {
  const snap = await crawler.snapshot("/post-property");
  const problems = await indexablePageProblems(snap, "/post-property");
  if (snap.status === 200) problems.push(...faqProblems("/post-property", snap).problems);
  const home = await crawler.snapshot("/");
  if (!home.anchors.some((a) => a.inFooter && pathOf(a.href) === "/post-property")) problems.push("/: no footer link to /post-property");
  expect(problems).toEqual([]);
}));

test(...check("seo.locality-faq", "UAT-205 locality FAQ: 3–6 questions equal to the visible text; none on thin localities", async ({ crawler, manifest }) => {
  requireSome("locality", manifest.localities);
  const texts = new Map<string, string>();
  const problems = await collect([...manifest.localities, ...manifest.thinLocalities], async (entry) => {
    const snap = await crawler.snapshot(entry.path);
    if (snap.status !== 200) return `${entry.path}: status ${snap.status}`;
    if (!entry.index) return nodesOfType(snap, "FAQPage").length ? `${entry.path}: thin locality (${entry.total}) has a FAQPage` : null;
    const { count, problems: found } = faqProblems(entry.path, snap);
    if (count && (count < 3 || count > 6)) found.push(`${entry.path}: ${count} FAQ questions (want 3–6)`);
    const faqText = JSON.stringify(nodesOfType(snap, "FAQPage")[0]?.mainEntity ?? "");
    for (const [other, text] of texts) if (text === faqText) found.push(`${entry.path}: same FAQ as ${other}`);
    texts.set(entry.path, faqText);
    return found;
  });
  expect(problems).toEqual([]);
}));

test(...check("seo.click-redirect", "§3.9 /r/{token}: 302 to the listing (live) or city hub (gone) or /, no-referrer, never indexed", async ({ crawler, api }) => {
  const problems: string[] = [];
  const cases: Array<{ token: string; want: string | RegExp; what: string }> = [{ token: "not-a-token", want: "/", what: "invalid token" }];
  if (await api.isMock()) {
    const fixtures = await api.get<{ named: Record<string, { ref: string; slug: string }> }>("/__fixtures");
    const live = fixtures.named.liveRentOwnerPrivate;
    const gone = fixtures.named.goneRented;
    const liveToken = await api.get<{ token: string }>("/__tokens", { params: { purpose: "promo", listing: live.ref, surface: "ALERT_EMAIL" } });
    const goneToken = await api.get<{ token: string }>("/__tokens", { params: { purpose: "promo", listing: gone.ref, surface: "ALERT_EMAIL" } });
    cases.push({ token: liveToken.token, want: listingPathOf(live), what: "live listing" });
    cases.push({ token: goneToken.token, want: /^\/city\/bengaluru(\/|$)/, what: "closed listing" });
  }
  for (const c of cases) {
    const path = `/r/${c.token}`;
    const res = await crawler.get(path);
    const target = res.location ? pathOf(res.location).split("?")[0] : "(none)";
    const ok = typeof c.want === "string" ? target === c.want : c.want.test(target);
    if (res.status !== 302 || !ok) problems.push(`/r/ (${c.what}): ${res.status} → ${target} (want 302 → ${c.want})`);
    if ((res.headers["referrer-policy"] ?? "") !== "no-referrer") problems.push(`/r/ (${c.what}): Referrer-Policy "${res.headers["referrer-policy"] ?? ""}" (want no-referrer)`);
    if (!/no-store/.test(res.headers["cache-control"] ?? "")) problems.push(`/r/ (${c.what}): Cache-Control "${res.headers["cache-control"] ?? ""}" (want no-store)`);
    if (!/noindex/.test(res.headers["x-robots-tag"] ?? "")) problems.push(`/r/ (${c.what}): no X-Robots-Tag noindex`);
  }
  expect(problems).toEqual([]);
}));

async function ogImageProblems(crawler: Crawler, page: string, url: string): Promise<string[]> {
  const res = await crawler.bytes(url, { "User-Agent": "facebookexternalhit/1.1" });
  if (res.status !== 200) return [`${page}: og:image ${url} answers ${res.status}`];
  const found: string[] = [];
  const info = imageInfo(res.body);
  if (!info) found.push(`${page}: og:image ${url} is not a PNG or JPEG (${res.headers["content-type"]})`);
  else if (info.width !== 1200 || info.height !== 630) found.push(`${page}: og:image is ${info.width}×${info.height} (want 1200×630)`);
  if (res.body.length >= 300 * 1024) found.push(`${page}: og:image is ${Math.round(res.body.length / 1024)} KB (want < 300 KB)`);
  if (url.startsWith(SITE_URL) || url.startsWith("/")) {
    if (!/noindex/.test(res.headers["x-robots-tag"] ?? "")) found.push(`${page}: og:image endpoint without X-Robots-Tag noindex`);
  }
  return found;
}

test(...check("seo.og-images", "UAT-207 OG images: 200, PNG or JPEG, 1200×630, < 300 KB; a closed listing's card is 404", async ({ crawler, manifest }) => {
  const pages: PageEntry[] = [...manifest.listings.slice(0, 2), ...manifest.landings.slice(0, 1), ...manifest.cities.slice(0, 1)];
  requireSome("page with an OG image", pages);
  const problems = await collect(pages, async (entry) => {
    const snap = await crawler.snapshot(entry.path);
    if (snap.status !== 200) return `${entry.path}: status ${snap.status}`;
    const image = snap.social["og:image"]?.[0];
    if (!image) return `${entry.path}: no og:image`;
    // Fetched the way a share preview does it: the image URL itself, on whatever origin it names.
    const url = image.startsWith(SITE_URL) ? image.replace(SITE_URL, "") : image;
    const fetchUrl = url.startsWith("/") ? `${BASE_URL}${url}` : url;
    return ogImageProblems(crawler, entry.path, fetchUrl);
  });
  for (const g of manifest.gone.slice(0, 1)) {
    const res = await crawler.get(`${g.path}/opengraph-image`);
    if (res.status !== 404 && res.status !== 410) problems.push(`${g.path}/opengraph-image: status ${res.status} (want 404 for a closed listing)`);
  }
  expect(problems).toEqual([]);
}));

/** Numbers that count results in a text: "12 flats", "20 homes", "7 properties". */
function countsIn(text: string): number[] {
  // "2 BHK Flats for Rent" names a bedroom count, not a number of homes.
  return [...text.matchAll(/\b(\d[\d,]*)\s+(?!bhk\b)(?:[\w-]+\s+){0,3}?(homes|flats|houses|properties|listings|villas|apartments|offices|shops|plots)\b/gi)].map((m) =>
    Number(m[1].replace(/,/g, "")),
  );
}

test(...check("seo.promoted-organic", "UAT-146 landing H1, title, description, intro counts and ItemList equal the organic search", async ({ crawler, manifest, api }) => {
  requireSome("landing", manifest.landings);
  const problems = await collect(manifest.landings, async (entry) => {
    const snap = await crawler.snapshot(entry.path);
    if (snap.status !== 200) return `${entry.path}: status ${snap.status}`;
    const organic = await organicSearch(api, searchParams(entry.criteria!, 20));
    const total = organic.results.totalElements;
    const found: string[] = [];
    for (const [where, text] of [["h1", snap.h1s.join(" ")], ["title", snap.title], ["description", snap.description], ["body", snap.text.slice(0, 1500)]] as const) {
      for (const n of countsIn(text)) if (n !== total) found.push(`${entry.path}: ${where} says ${n} (organic total is ${total})`);
    }
    const itemList = nodesOfType(snap, "ItemList")[0];
    const urls = ((itemList?.itemListElement as Array<{ url: string }>) ?? []).map((i) => i.url);
    const want = organic.results.content.map((l) => `${SITE_URL}${listingPathOf(l)}`);
    if (JSON.stringify(urls) !== JSON.stringify(want)) {
      found.push(`${entry.path}: ItemList (${urls.length}) is not the organic first page (${want.length}) in order`);
    }
    const allTypes = jsonLdNodes(snap).flatMap(typesOf);
    if (allTypes.includes("Product")) found.push(`${entry.path}: a landing carries Product nodes (promoted or organic cards must not)`);
    return found;
  });
  expect(problems).toEqual([]);
}));
