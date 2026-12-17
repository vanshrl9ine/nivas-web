import { IS_PRODUCTION_ENV, SITE_URL } from "../env";
import { check, expect, test } from "../fixtures/test";
import type { Crawler } from "./lib/crawler";
import { pathOf } from "./lib/crawler";
import { canonicalProblems, collect, expectedCanonical, normalUrl, onSite, robots } from "./lib/rules";

/**
 * robots.txt and sitemaps (test-strategy §2.5; tech-design §5; backlog §3.9; UAT-110, 111).
 */

const DISALLOWED = [
  "/search",
  "/dashboard",
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/shortlist",
  "/saved-searches",
  "/notifications",
  "/enquiries",
  "/account",
  "/admin",
  "/alerts/",
  "/r/",
  "/compare",
  "/api/",
];

const SITEMAP_NS = "http://www.sitemaps.org/schemas/sitemap/0.9";
const ISO = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2}))?$/;

test(...check("seo.robots-txt", "UAT-110 robots.txt for this environment, with the sitemap", async ({ crawler }) => {
  const res = await crawler.get("/robots.txt");
  const problems: string[] = [];
  if (res.status !== 200) problems.push(`/robots.txt: status ${res.status}`);
  if (!res.contentType.startsWith("text/plain")) problems.push(`/robots.txt: content-type ${res.contentType} (want text/plain)`);
  const lines = res.body.split("\n").map((l) => l.replace(/#.*/, "").trim()).filter(Boolean);
  const disallows = lines.filter((l) => /^disallow:/i.test(l)).map((l) => l.replace(/^disallow:\s*/i, ""));
  if (IS_PRODUCTION_ENV) {
    if (disallows.includes("/")) problems.push("/robots.txt: Disallow: / in production");
    for (const path of DISALLOWED) if (!disallows.includes(path)) problems.push(`/robots.txt: no "Disallow: ${path}"`);
    const sitemaps = lines.filter((l) => /^sitemap:/i.test(l)).map((l) => l.replace(/^sitemap:\s*/i, ""));
    if (!sitemaps.includes(`${SITE_URL}/sitemap.xml`)) problems.push(`/robots.txt: no "Sitemap: ${SITE_URL}/sitemap.xml" (found ${sitemaps.join(", ") || "none"})`);
  } else if (!disallows.includes("/")) {
    problems.push("/robots.txt: outside production it must be Disallow: /");
  }
  expect(problems).toEqual([]);
}));

interface Child {
  loc: string;
  path: string;
  urls: Array<{ loc: string; lastmod: string | null }>;
}

/** The sitemap index and every child, parsed. */
async function readSitemaps(crawler: Crawler): Promise<{ problems: string[]; children: Child[] }> {
  const problems: string[] = [];
  const index = await crawler.get("/sitemap.xml");
  if (index.status !== 200) return { problems: [`/sitemap.xml: status ${index.status}`], children: [] };
  if (!/xml/.test(index.contentType)) problems.push(`/sitemap.xml: content-type ${index.contentType}`);
  const doc = await crawler.xml(index.body);
  if (doc.error) return { problems: [...problems, `/sitemap.xml: not valid XML (${doc.error})`], children: [] };
  if (doc.root !== "sitemapindex" || doc.namespace !== SITEMAP_NS) problems.push(`/sitemap.xml: root <${doc.root}> in ${doc.namespace} (want sitemapindex in ${SITEMAP_NS})`);
  const children: Child[] = [];
  for (const entry of doc.entries) {
    if (!onSite(entry.loc)) problems.push(`/sitemap.xml: child ${entry.loc} is not on ${SITE_URL}`);
    if (entry.lastmod && !ISO.test(entry.lastmod)) problems.push(`/sitemap.xml: lastmod "${entry.lastmod}" is not ISO-8601`);
    const path = pathOf(entry.loc);
    const res = await crawler.get(path);
    if (res.status !== 200) {
      problems.push(`${path}: status ${res.status}`);
      continue;
    }
    if (!/xml/.test(res.contentType)) problems.push(`${path}: content-type ${res.contentType}`);
    const child = await crawler.xml(res.body);
    if (child.error) {
      problems.push(`${path}: not valid XML (${child.error})`);
      continue;
    }
    if (child.root !== "urlset" || child.namespace !== SITEMAP_NS) problems.push(`${path}: root <${child.root}> (want urlset in ${SITEMAP_NS})`);
    if (child.entries.length > 50_000) problems.push(`${path}: ${child.entries.length} URLs (max 50,000)`);
    if (Buffer.byteLength(res.body) > 50 * 1024 * 1024) problems.push(`${path}: larger than 50 MB`);
    children.push({ loc: entry.loc, path, urls: child.entries });
  }
  if (!children.length) problems.push("/sitemap.xml: no child sitemaps");
  return { problems, children };
}

test(...check("seo.sitemap.structure", "UAT-111 sitemap index and children are valid, on the site origin, with ISO lastmod", async ({ crawler }) => {
  const { problems, children } = await readSitemaps(crawler);
  for (const child of children) {
    for (const url of child.urls) {
      if (!onSite(url.loc)) problems.push(`${child.path}: <loc>${url.loc}</loc> is not on ${SITE_URL}`);
      if (url.lastmod && !ISO.test(url.lastmod)) problems.push(`${child.path}: lastmod "${url.lastmod}" for ${url.loc}`);
    }
  }
  const names = children.map((c) => c.path);
  for (const want of ["/sitemaps/static.xml", "/sitemaps/cities.xml", "/sitemaps/localities.xml", "/sitemaps/landings.xml"]) {
    if (!names.includes(want)) problems.push(`/sitemap.xml: does not list ${want}`);
  }
  if (!names.some((n) => /^\/sitemaps\/listings-\d+\.xml$/.test(n))) problems.push("/sitemap.xml: no listings-N.xml child");
  expect(problems).toEqual([]);
}));

test(...check("seo.sitemap.coverage", "UAT-111 every indexable page is in a sitemap; noindex, gone and private pages are not", async ({ crawler, manifest }) => {
  const { problems, children } = await readSitemaps(crawler);
  const listed = new Set(children.flatMap((c) => c.urls.map((u) => normalUrl(u.loc))));
  const must = [manifest.home, ...manifest.cities, ...manifest.localities, ...manifest.landings, ...manifest.listings, ...manifest.byOwnerLandings.filter((e) => e.index)];
  for (const entry of must) if (!listed.has(normalUrl(expectedCanonical(entry.path)))) problems.push(`missing from the sitemaps: ${entry.path}`);
  const mustNot = [
    ...manifest.emptyCities.map((e) => e.path),
    ...manifest.thinLocalities.map((e) => e.path),
    ...manifest.thinLandings.map((e) => e.path),
    ...manifest.commercialListings.map((e) => e.path),
    ...manifest.gone.map((g) => g.path),
    ...manifest.privatePaths,
    "/search",
  ];
  for (const path of mustNot) if (listed.has(normalUrl(expectedCanonical(path)))) problems.push(`in a sitemap but must not be: ${path}`);
  for (const loc of listed) {
    const path = pathOf(loc);
    if (/^\/r\//.test(path) || /opengraph-image|twitter-image/.test(path)) problems.push(`in a sitemap but must not be: ${path}`);
  }
  expect(problems).toEqual([]);
}));

test(...check("seo.sitemap.static-pages", "UAT-222, UAT-231 static pages, /safety and /post-property are in the static sitemap", async ({ crawler, manifest }) => {
  const res = await crawler.get("/sitemaps/static.xml");
  if (res.status !== 200) throw new Error(`/sitemaps/static.xml: status ${res.status}`);
  const doc = await crawler.xml(res.body);
  const listed = new Set(doc.entries.map((e) => normalUrl(e.loc)));
  const problems = [manifest.home, ...manifest.staticPages]
    .filter((e) => !listed.has(normalUrl(expectedCanonical(e.path))))
    .map((e) => `/sitemaps/static.xml: missing ${e.path}`);
  expect(problems).toEqual([]);
}));

test(...check("seo.sitemap.sample-live", "UAT-111 sampled sitemap URLs answer 200, are self-canonical and indexable", async ({ crawler }) => {
  const { problems, children } = await readSitemaps(crawler);
  for (const child of children) {
    const step = Math.max(1, Math.floor(child.urls.length / 25));
    const sample = child.urls.filter((_, i) => i % step === 0).slice(0, 25);
    problems.push(
      ...(await collect(sample, async (url) => {
        const path = pathOf(url.loc);
        const snap = await crawler.snapshot(path);
        if (snap.status !== 200) return `${child.path}: ${path} answers ${snap.status}`;
        const found = canonicalProblems(snap, url.loc).map((p) => `${child.path}: ${p}`);
        if (IS_PRODUCTION_ENV && robots(snap).noindex) found.push(`${child.path}: ${path} is noindex`);
        return found;
      })),
    );
  }
  expect(problems).toEqual([]);
}));

test(...check("seo.sitemap.unknown-file", "§3.9 an unknown sitemap file is a 404", async ({ crawler }) => {
  const problems = await collect(["/sitemaps/nope.xml", "/sitemaps/listings-999.xml", "/sitemaps/listings-x.xml"], async (path) => {
    const res = await crawler.get(path);
    return res.status === 404 ? null : `${path}: status ${res.status} (want 404)`;
  });
  expect(problems).toEqual([]);
}));
