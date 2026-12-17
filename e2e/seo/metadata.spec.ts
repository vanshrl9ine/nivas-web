import { IS_PRODUCTION_ENV, SITE_URL } from "../env";
import { check, expect, test } from "../fixtures/test";
import type { PageEntry } from "./lib/manifest";
import { canonicalProblems, collect, expectedCanonical, normalUrl, onSite, requireSome, robots } from "./lib/rules";

/**
 * Head metadata (test-strategy §2.5; tech-design §3; UAT-103…105, 112, 120):
 * titles and descriptions, canonicals, robots per route class, Open Graph and
 * Twitter cards, lang and hreflang.
 */

const SUFFIX = /\s*\|\s*Nivas$/;

test(...check("seo.meta.title-description", "UAT-103 titles 30–65 and descriptions 70–160 characters, unique per page", async ({ crawler, manifest }) => {
  const titles = new Map<string, string>();
  const descriptions = new Map<string, string>();
  const problems = await collect(manifest.indexable, async (entry) => {
    const snap = await crawler.snapshot(entry.path);
    if (snap.status !== 200) return `${entry.path}: status ${snap.status}`;
    const found: string[] = [];
    if (snap.titles.length !== 1) found.push(`${entry.path}: ${snap.titles.length} <title> elements`);
    const t = snap.title;
    if (t.length < 30 || t.length > 65) found.push(`${entry.path}: title is ${t.length} characters (30–65): "${t}"`);
    if (titles.has(t)) found.push(`${entry.path}: same title as ${titles.get(t)}: "${t}"`);
    titles.set(t, entry.path);
    const d = snap.description;
    if (snap.descriptions.length !== 1) found.push(`${entry.path}: ${snap.descriptions.length} meta descriptions`);
    else if (d.length < 70 || d.length > 160) found.push(`${entry.path}: description is ${d.length} characters (70–160): "${d}"`);
    if (d && descriptions.has(d)) found.push(`${entry.path}: same description as ${descriptions.get(d)}`);
    if (d) descriptions.set(d, entry.path);
    return found;
  });
  expect(problems).toEqual([]);
}));

test(...check("seo.meta.title-from-data", "UAT-103 titles are built from the page's data", async ({ crawler, manifest }) => {
  const expectations: Array<[PageEntry, (title: string) => string | null]> = [
    ...manifest.cities.map((e) => [e, (t: string) => (t.includes(e.city!.name) ? null : `does not name ${e.city!.name}`)] as [PageEntry, (t: string) => string | null]),
    ...manifest.localities.map((e) => [e, (t: string) => (t.includes(e.locality!.name) && t.includes(e.city!.name) ? null : `does not name ${e.locality!.name}, ${e.city!.name}`)] as [PageEntry, (t: string) => string | null]),
    ...manifest.landings.map((e) => {
      const c = e.criteria!;
      const place = c.locality?.name ?? c.cityName;
      const deal = c.listingType === "RENT" ? /for rent/i : /for sale/i;
      return [e, (t: string) => (t.includes(place) && deal.test(t) ? null : `does not say "${c.listingType === "RENT" ? "for Rent" : "for Sale"} in ${place}"`)] as [PageEntry, (t: string) => string | null];
    }),
    ...manifest.listings.map((e) => {
      const l = e.listing!;
      return [e, (t: string) => {
        const misses = [l.city.name, l.locality?.name].filter((w): w is string => Boolean(w) && !t.includes(w!));
        if (l.title && t.replace(SUFFIX, "").includes(l.title)) return "uses the seller's own title (seller text never goes in <title>)";
        return misses.length ? `does not name ${misses.join(", ")}` : null;
      }] as [PageEntry, (t: string) => string | null];
    }),
  ];
  const problems = await collect(expectations, async ([entry, rule]) => {
    const snap = await crawler.snapshot(entry.path);
    if (snap.status !== 200) return `${entry.path}: status ${snap.status}`;
    const why = rule(snap.title);
    return why ? `${entry.path}: title "${snap.title}" ${why}` : null;
  });
  expect(problems).toEqual([]);
}));

test(...check("seo.canonical.indexable", "UAT-104 indexable pages are self-canonical on the site origin", async ({ crawler, manifest }) => {
  const problems = await collect(manifest.indexable, async (entry) => {
    const snap = await crawler.snapshot(entry.path);
    if (snap.status !== 200) return `${entry.path}: status ${snap.status}`;
    return canonicalProblems(snap, expectedCanonical(entry.path));
  });
  expect(problems).toEqual([]);
}));

test(...check("seo.canonical.query-params", "UAT-104 tracking and filter parameters never reach a canonical; the page is noindex, follow", async ({ crawler, manifest }) => {
  const bases = [manifest.cities[0], manifest.landings[0], manifest.listings[0]].filter(Boolean);
  requireSome("page to add parameters to", bases);
  const problems = await collect(bases, async (entry) => {
    const found: string[] = [];
    const tracked = `${entry.path}?utm_source=newsletter&gclid=abc123`;
    const snap = await crawler.snapshot(tracked);
    if (snap.status !== 200) return `${tracked}: status ${snap.status}`;
    found.push(...canonicalProblems(snap, expectedCanonical(entry.path)));
    if (entry.kind === "landing") {
      const filtered = `${entry.path}?sort=PRICE_ASC&furnishing=FULLY_FURNISHED`;
      const f = await crawler.snapshot(filtered);
      if (f.status !== 200) return [...found, `${filtered}: status ${f.status}`];
      found.push(...canonicalProblems(f, expectedCanonical(entry.path)));
      const r = robots(f);
      if (!r.noindex || r.nofollow) found.push(`${filtered}: robots "${r.raw}" (want noindex, follow)`);
    }
    return found;
  });
  expect(problems).toEqual([]);
}));

test(...check("seo.robots.indexable", "UAT-112 indexable pages carry no noindex (meta or header)", async ({ crawler, manifest }) => {
  const problems = await collect(manifest.indexable, async (entry) => {
    const snap = await crawler.snapshot(entry.path);
    if (snap.status !== 200) return `${entry.path}: status ${snap.status}`;
    const r = robots(snap);
    if (IS_PRODUCTION_ENV) return r.noindex || r.nofollow ? `${entry.path}: robots "${r.raw}" on an indexable page` : null;
    // Outside production every page says noindex (tech-design §3.1).
    return /noindex/.test(snap.headers["x-robots-tag"] ?? "") ? null : `${entry.path}: no X-Robots-Tag noindex outside production`;
  });
  expect(problems).toEqual([]);
}));

test(...check("seo.robots.thin", "UAT-112 thin and empty public pages are noindex, follow", async ({ crawler, manifest }) => {
  const thin = [
    ...manifest.emptyCities,
    ...manifest.thinLocalities,
    ...manifest.thinLandings,
    ...manifest.byOwnerLandings.filter((e) => !e.index),
    ...manifest.commercialLandings.filter((e) => !e.index),
  ];
  requireSome("thin page", thin);
  const problems = await collect(thin, async (entry) => {
    const snap = await crawler.snapshot(entry.path);
    if (snap.status !== 200) return `${entry.path}: status ${snap.status} (want 200 with noindex, follow; ${entry.total} listings)`;
    const r = robots(snap);
    return r.noindex && !r.nofollow ? null : `${entry.path}: robots "${r.raw}" (want noindex, follow; ${entry.total} listings)`;
  });
  expect(problems).toEqual([]);
}));

test(...check("seo.robots.search", "UAT-112 /search is noindex, follow", async ({ crawler }) => {
  const problems = await collect(["/search", "/search?city=bengaluru&bedrooms=2"], async (path) => {
    const snap = await crawler.snapshot(path);
    if (snap.status !== 200) return `${path}: status ${snap.status}`;
    const r = robots(snap);
    return r.noindex && !r.nofollow ? null : `${path}: robots "${r.raw}" (want noindex, follow)`;
  });
  expect(problems).toEqual([]);
}));

test(...check("seo.robots.private", "UAT-112 private routes are noindex, nofollow", async ({ crawler, manifest }) => {
  const problems = await collect(manifest.privatePaths, async (path) => {
    const snap = await crawler.snapshot(path);
    if (snap.status >= 300 && snap.status < 400) return null; // e.g. /admin redirecting a visitor
    const r = robots(snap);
    // A route that does not exist yet is the journeys' business; here it only must not be indexable.
    if (snap.status === 404) return r.noindex ? null : `${path}: 404 without noindex`;
    if (snap.status !== 200) return `${path}: status ${snap.status}`;
    return r.noindex && r.nofollow ? null : `${path}: robots "${r.raw}" (want noindex, nofollow)`;
  });
  expect(problems).toEqual([]);
}));

test(...check("seo.robots.commercial-detail", "PD-D7 office and shop detail pages are 200 and noindex", async ({ crawler, manifest }) => {
  requireSome("commercial listing", manifest.commercialListings);
  const problems = await collect(manifest.commercialListings, async (entry) => {
    const snap = await crawler.snapshot(entry.path);
    if (snap.status !== 200) return `${entry.path}: status ${snap.status} (want 200)`;
    return robots(snap).noindex ? null : `${entry.path}: robots "${robots(snap).raw}" (want noindex)`;
  });
  expect(problems).toEqual([]);
}));

test(...check("seo.meta.social", "UAT-105 Open Graph and Twitter cards on indexable pages", async ({ crawler, manifest }) => {
  const problems = await collect(manifest.indexable, async (entry) => {
    const snap = await crawler.snapshot(entry.path);
    if (snap.status !== 200) return `${entry.path}: status ${snap.status}`;
    const one = (key: string) => snap.social[key]?.[0] ?? "";
    const found: string[] = [];
    for (const key of ["og:title", "og:description", "og:type", "og:url", "og:image", "og:site_name", "og:locale", "twitter:card", "twitter:title"]) {
      if (!one(key)) found.push(`${entry.path}: no ${key}`);
    }
    if (one("og:url") && normalUrl(one("og:url")) !== normalUrl(expectedCanonical(entry.path))) found.push(`${entry.path}: og:url ${one("og:url")} is not the canonical`);
    if (one("og:image") && !/^https?:\/\//.test(one("og:image"))) found.push(`${entry.path}: og:image "${one("og:image")}" is not absolute`);
    if (one("og:site_name") && one("og:site_name") !== "Nivas") found.push(`${entry.path}: og:site_name "${one("og:site_name")}"`);
    if (one("og:locale") && one("og:locale") !== "en_IN") found.push(`${entry.path}: og:locale "${one("og:locale")}" (want en_IN)`);
    if (one("twitter:card") && one("twitter:card") !== "summary_large_image") found.push(`${entry.path}: twitter:card "${one("twitter:card")}"`);
    if (entry.kind === "listing") {
      const l = entry.listing!;
      const covers = [l.images[0]?.og, l.images[0]?.url].filter(Boolean);
      const img = one("og:image");
      if (covers.length && img && !covers.some((c) => img === c) && onSite(img) === false) {
        found.push(`${entry.path}: og:image ${img} is neither the cover photo nor a generated card on ${SITE_URL}`);
      }
    }
    return found;
  });
  expect(problems).toEqual([]);
}));

test(...check("seo.meta.lang-hreflang", "UAT-120 lang=en-IN everywhere; hreflang en-IN and x-default point at the canonical", async ({ crawler, manifest }) => {
  const problems = await collect([...manifest.indexable, ...manifest.privatePaths.slice(0, 2).map((path) => ({ path, kind: "private" }) as unknown as PageEntry)], async (entry) => {
    const snap = await crawler.snapshot(entry.path);
    if (snap.status !== 200) return `${entry.path}: status ${snap.status}`;
    const found: string[] = [];
    if (snap.lang !== "en-IN") found.push(`${entry.path}: <html lang="${snap.lang}"> (want en-IN)`);
    if ((entry.kind as string) === "private") return found;
    const canonical = expectedCanonical(entry.path);
    for (const lang of ["en-IN", "x-default"]) {
      const links = snap.alternates.filter((a) => a.hreflang.toLowerCase() === lang.toLowerCase());
      if (links.length !== 1 || normalUrl(links[0].href) !== normalUrl(canonical)) {
        found.push(`${entry.path}: hreflang ${lang} → ${links.map((l) => l.href).join(", ") || "(none)"} (want ${canonical})`);
      }
    }
    return found;
  });
  expect(problems).toEqual([]);
}));
