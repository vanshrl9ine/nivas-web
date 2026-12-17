import { check, expect, test } from "../fixtures/test";
import type { Crawler } from "./lib/crawler";
import { pathOf } from "./lib/crawler";
import { landingPath, listingPathOf } from "./lib/manifest";
import { collect, nodesOfType, PERMANENT, redirectProblem, requireSome, robots } from "./lib/rules";

/**
 * Redirects and status codes on raw responses, redirects not followed
 * (test-strategy §2.5; tech-design §2.4–2.5; backlog §3.9, §3.19; UAT-113…119, 126).
 * Moves are one hop, 301 or 308, never 302/307, and land on a 200.
 */

async function oneHop(crawler: Crawler, from: string, to: string): Promise<string | null> {
  const res = await crawler.get(from);
  const problem = redirectProblem(res, to);
  if (problem) return problem;
  const landed = await crawler.get(to);
  if (landed.status !== 200) return `${from} → ${to}, which answers ${landed.status} (want 200 in one hop)`;
  return null;
}

test(...check("seo.redirect.legacy-id", "UAT-113 /properties/{uuid} → 301 to the slugged URL in one hop", async ({ crawler, manifest }) => {
  requireSome("live listing", manifest.listings);
  const problems = await collect(manifest.listings.slice(0, 3), (e) => oneHop(crawler, `/properties/${e.listing!.id}`, e.path));
  expect(problems).toEqual([]);
}));

test(...check("seo.redirect.bare-ref", "DEC-16 /properties/{ref} (email links) → 301 to the slugged URL", async ({ crawler, manifest }) => {
  const problems = await collect(manifest.listings.slice(0, 3), (e) => oneHop(crawler, `/properties/${e.listing!.ref}`, e.path));
  expect(problems).toEqual([]);
}));

test(...check("seo.redirect.wrong-slug", "UAT-126 an old or wrong slug with a valid ref → 301 to the current slug", async ({ crawler, manifest }) => {
  const problems = await collect(manifest.liveForRedirects, (l) =>
    oneHop(crawler, `/properties/1-bhk-old-title-in-somewhere-${l.ref}`, listingPathOf(l)),
  );
  expect(problems).toEqual([]);
}));

test(...check("seo.redirect.case", "UAT-114 upper case in a public path → 301 to lower case, query kept", async ({ crawler, manifest }) => {
  const city = manifest.cities[0];
  const landing = manifest.landings[0];
  const listing = manifest.listings[0];
  const cases: Array<[string, string]> = [];
  if (city) cases.push([`/city/${city.city!.name}`, city.path]);
  if (landing) cases.push([landing.path.toUpperCase().replace("/RENT/", "/rent/").replace("/BUY/", "/buy/"), landing.path]);
  if (landing) cases.push([`${landing.path.replace("flats", "Flats")}?page=2`, `${landing.path}?page=2`]);
  if (listing) cases.push([listing.path.replace("/properties/", "/Properties/"), listing.path]);
  requireSome("case to test", cases);
  const problems = await collect(cases, async ([from, to]) => redirectProblem(await crawler.get(from), to));
  expect(problems).toEqual([]);
}));

test(...check("seo.redirect.trailing-slash", "UAT-115 a trailing slash → 301/308 to the bare path, case fixed in the same hop", async ({ crawler, manifest }) => {
  const city = manifest.cities[0];
  requireSome("city", [city].filter(Boolean));
  const cases: Array<[string, string]> = [
    [`${city.path}/`, city.path],
    [`/city/${city.city!.name}/`, city.path],
  ];
  if (manifest.landings[0]) cases.push([`${manifest.landings[0].path}/`, manifest.landings[0].path]);
  const problems = await collect(cases, ([from, to]) => oneHop(crawler, from, to));
  expect(problems).toEqual([]);
}));

test(...check("seo.redirect.places", "§3.9 a city alias or renamed locality → 301/308 to the current slug", async ({ crawler, manifest }) => {
  requireSome("place move (alias or renamed locality)", manifest.placeMoves);
  const problems = await collect(manifest.placeMoves, ({ from, to }) => oneHop(crawler, from, to));
  expect(problems).toEqual([]);
}));

test(...check("seo.redirect.landing-moves", "DEC-114 d, PM-ADMIN-SEO-03 a landing under a city alias or renamed locality (with any case, slash or ?page=1 fix) is one 301/308 to the current landing", async ({ crawler, manifest }) => {
  requireSome("moved landing (E2E_CITY_ALIAS / E2E_RENAMED_LOCALITY)", manifest.landingMoves);
  const problems = await collect(manifest.landingMoves, ({ from, to }) => oneHop(crawler, from, to));
  expect(problems).toEqual([]);
}));

// Landings paginate; the locality hub does not (DEC-46-fe1 g: first 20, "see all" via its landings), so a
// `?page=` on the hub must not make a second indexable URL: it keeps the hub's own canonical.
test(...check("seo.redirect.page-one", "§3.9 ?page=1 → 301 to the URL without it; the unpaginated hub keeps its canonical", async ({ crawler, manifest }) => {
  requireSome("landing", manifest.landings);
  const problems = await collect(manifest.landings.slice(0, 2), async (e) => redirectProblem(await crawler.get(`${e.path}?page=1`), e.path));
  for (const hub of manifest.localities.slice(0, 1)) {
    const snap = await crawler.snapshot(`${hub.path}?page=2`);
    const canonical = snap.canonicals[0] ? pathOf(snap.canonicals[0]) : "(none)";
    if (snap.status === 200 && canonical !== hub.path) problems.push(`${hub.path}?page=2: canonical ${canonical} (want ${hub.path})`);
  }
  expect(problems).toEqual([]);
}));

test(...check("seo.status.gone", "UAT-117 a removed listing answers 410 with a branded, noindex page that links on", async ({ crawler, manifest }) => {
  requireSome("removed listing (E2E_GONE_REFS when not on the mock)", manifest.gone);
  const problems = await collect(manifest.gone, async (g) => {
    const found: string[] = [];
    for (const path of [g.path, `/properties/${g.ref}`, ...(g.id ? [`/properties/${g.id}`] : [])]) {
      const snap = await crawler.snapshot(path);
      if (snap.status !== 410) {
        found.push(`${path} (${g.status}): status ${snap.status}${snap.location ? ` → ${pathOf(snap.location)}` : ""} (want 410)`);
        continue;
      }
      if (!snap.contentType.includes("text/html")) found.push(`${path}: 410 content-type ${snap.contentType}`);
      if (!robots(snap).noindex) found.push(`${path}: 410 page is not noindex`);
      if (snap.jsonLd.length) found.push(`${path}: 410 page carries JSON-LD`);
      if (!snap.anchors.some((a) => a.href.includes(`/city/${g.citySlug}`))) found.push(`${path}: 410 page has no link to /city/${g.citySlug}`);
      if (!/public/.test(snap.headers["cache-control"] ?? "")) found.push(`${path}: 410 Cache-Control "${snap.headers["cache-control"] ?? ""}" (want public, max-age=300)`);
    }
    return found;
  });
  expect(problems).toEqual([]);
}));

test(...check("seo.status.listing-not-found", "UAT-118 unknown, never-published and malformed listing URLs answer 404", async ({ crawler, manifest }) => {
  const problems = await collect(manifest.notFoundPaths, async (path) => {
    const res = await crawler.get(path);
    return res.status === 404 ? null : `${path}: status ${res.status}${res.location ? ` → ${pathOf(res.location)}` : ""} (want 404)`;
  });
  expect(problems).toEqual([]);
}));

test(...check("seo.status.unknown-city", "§3.9 unknown and inactive cities and localities answer 404", async ({ crawler, manifest }) => {
  const city = manifest.cities[0];
  const paths = [...manifest.unknownCityPaths, ...(city ? [`${city.path}/zz-nowhere`] : [])];
  const problems = await collect(paths, async (path) => {
    const res = await crawler.get(path);
    return res.status === 404 ? null : `${path}: status ${res.status} (want 404)`;
  });
  expect(problems).toEqual([]);
}));

test(...check("seo.status.empty-city", "UAT-209 a launch city with no listings answers 200, noindex, follow", async ({ crawler, manifest }) => {
  requireSome("active city with no listings", manifest.emptyCities);
  const problems = await collect(manifest.emptyCities, async (e) => {
    const snap = await crawler.snapshot(e.path);
    if (snap.status !== 200) return `${e.path}: status ${snap.status} (want 200)`;
    const r = robots(snap);
    const found = r.noindex && !r.nofollow ? [] : [`${e.path}: robots "${r.raw}" (want noindex, follow)`];
    if (!snap.text.includes(e.city!.name)) found.push(`${e.path}: does not name ${e.city!.name}`);
    return found;
  });
  expect(problems).toEqual([]);
}));

test(...check("seo.status.facet-grammar", "§3.19 facet grammar violations and unknown places answer 404", async ({ crawler, manifest }) => {
  const city = manifest.cities[0]?.city?.slug ?? "bengaluru";
  const paths = [
    `/rent/plots-in-${city}`,
    `/rent/2-bhk-plots-in-${city}`,
    `/rent/6-bhk-flats-in-${city}`,
    `/buy/2-bhk-shops-in-${city}`,
    `/rent/shops-in-${city}-by-owner`,
    `/rent/2-bhk-studio-apartments-in-${city}`,
    `/rent/flats-in-zz-nowhere`,
    `/rent/flats-in-zz-nowhere-${city}`,
    `/rent/castles-in-${city}`,
    `/lease/flats-in-${city}`,
    `/rent/flats-${city}`,
  ];
  const problems = await collect(paths, async (path) => {
    const res = await crawler.get(path);
    return res.status === 404 ? null : `${path}: status ${res.status} (want 404)`;
  });
  expect(problems).toEqual([]);
}));

test(...check("seo.status.page-past-last", "§3.9 a page number past the last page of a landing answers 404", async ({ crawler, manifest }) => {
  // Landings are the paginated pages (DEC-46-fe1 g, h); the locality hub has no pages.
  const pages = manifest.landings.slice(0, 2);
  requireSome("paginated page", pages);
  const problems = await collect(pages, async (e) => {
    const res = await crawler.get(`${e.path}?page=99`);
    return res.status === 404 ? null : `${e.path}?page=99: status ${res.status} (want 404)`;
  });
  expect(problems).toEqual([]);
}));

test(...check("seo.status.no-temporary-redirects", "UAT-113…115 no public page answers 302 or 307", async ({ crawler, manifest }) => {
  const paths = [
    ...manifest.publicPages.map((e) => e.path),
    ...manifest.listings.map((e) => `/properties/${e.listing!.id}`),
    ...manifest.placeMoves.map((m) => m.from),
    ...(manifest.landings[0] ? [`${manifest.landings[0].path}/`, landingPath(manifest.landings[0].criteria!).toUpperCase()] : []),
  ];
  const problems = await collect(paths, async (path) => {
    const res = await crawler.get(path);
    if ([302, 303, 307].includes(res.status)) return `${path}: ${res.status} (permanent moves are 301/308)`;
    if (PERMANENT.includes(res.status) && res.location) {
      const next = await crawler.get(pathOf(res.location));
      if (next.status >= 300 && next.status < 400) return `${path}: a redirect chain (${res.status} → ${next.status})`;
    }
    return null;
  });
  expect(problems).toEqual([]);
}));

test(...check("seo.status.not-found-page", "UAT-119 unknown URLs: 404, branded page with search and city links, noindex", async ({ crawler, manifest }) => {
  const snap = await crawler.snapshot("/no-such-page-e2e");
  const problems: string[] = [];
  if (snap.status !== 404) problems.push(`/no-such-page-e2e: status ${snap.status} (want 404)`);
  if (!robots(snap).noindex) problems.push("404 page is not noindex");
  if (!/nivas/i.test(snap.title)) problems.push(`404 title "${snap.title}" does not carry the site name`);
  if (!snap.searchForms) problems.push("404 page has no search box");
  const cityLinks = manifest.cities.filter((c) => snap.anchors.some((a) => a.href.endsWith(c.path))).length;
  if (cityLinks < Math.min(3, manifest.cities.length)) problems.push(`404 page links to ${cityLinks} city hubs (want ≥ 3)`);
  if (nodesOfType(snap, "Product").length) problems.push("404 page carries listing JSON-LD");
  expect(problems).toEqual([]);
}));

// DEC-114 b, PM-SEEKER-05: what the proxy can know is missing gets the app's own not-found page, rendered on
// the server: not Next's empty `<html id="__next_error__">` shell whose 404 only shows after JavaScript.
test(...check("seo.status.not-found-ssr", "DEC-114 b, PM-SEEKER-05 an unknown city, locality, landing place or listing answers 404 with the branded page in the raw HTML: one h1, one noindex, links on", async ({ crawler, manifest }) => {
  const city = manifest.cities[0]?.path ?? "/city/bengaluru";
  const paths = ["/city/atlantis", "/properties/zzzzzzzz", `${city}/atlantis`, "/rent/flats-in-atlantis", "/properties/not-a-listing", "/no-such-page-e2e"];
  const problems = await collect(paths, async (path) => {
    const snap = await crawler.snapshot(path);
    const found: string[] = [];
    if (snap.status !== 404) return `${path}: status ${snap.status}${snap.location ? ` → ${pathOf(snap.location)}` : ""} (want 404)`;
    if (/id="__next_error__"/.test(snap.body)) found.push(`${path}: Next's client-rendered error shell (id="__next_error__")`);
    if (snap.h1s.length !== 1) found.push(`${path}: ${snap.h1s.length} h1 in the raw HTML (want 1)`);
    else if (!/not found|can't find|cannot find|couldn't find|no such/i.test(snap.h1s[0])) found.push(`${path}: h1 "${snap.h1s[0]}" does not say the page is missing`);
    const noindex = snap.robotsMeta.filter((m) => /\bnoindex\b/.test(m)).length;
    if (noindex !== 1) found.push(`${path}: ${noindex} noindex robots meta (want exactly 1): ${JSON.stringify(snap.robotsMeta)}`);
    if (!/nivas/i.test(snap.title)) found.push(`${path}: title "${snap.title}" does not carry the site name`);
    if (!snap.anchors.some((a) => pathOf(a.href) === "/")) found.push(`${path}: no link home in the raw HTML (no site layout)`);
    if (!snap.anchors.some((a) => /\/city\/[a-z0-9-]+$/.test(pathOf(a.href)))) found.push(`${path}: no city link in the raw HTML`);
    return found;
  });
  expect(problems).toEqual([]);
}));

test(...check("seo.status.soft-404", "test-strategy §2.5 no page that says 'not found' or 'no longer available' answers 200", async ({ crawler, manifest }) => {
  const paths = [
    ...manifest.publicPages.map((e) => e.path),
    ...manifest.notFoundPaths,
    ...manifest.unknownCityPaths,
    ...manifest.gone.map((g) => g.path),
    "/no-such-page-e2e",
  ];
  const problems = await collect(paths, async (path) => {
    const snap = await crawler.snapshot(path);
    if (snap.status !== 200) return null;
    const said = /(page|listing|property|city|home) (was )?not found|no longer available|could(n't| not) find (this|that) (page|listing)|does not exist/i.exec(
      `${snap.title} ${snap.h1s.join(" ")}`,
    );
    return said ? `${path}: answers 200 but says "${said[0]}"` : null;
  });
  expect(problems).toEqual([]);
}));
