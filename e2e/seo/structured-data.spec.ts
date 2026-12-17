import { SITE_URL } from "../env";
import { check, expect, test } from "../fixtures/test";
import { listingPathOf } from "./lib/manifest";
import {
  collect,
  companyPhonesOn,
  expectedCanonical,
  jsonLdNodes,
  listingLinks,
  nodesOfType,
  onSite,
  personalData,
  requireSome,
  schemaErrors,
  typesOf,
  type JsonLdNode,
} from "./lib/rules";

/**
 * Structured data (test-strategy §2.5; tech-design §4; UAT-106…109, 107 no-PII,
 * 160 JSON-LD part). Every block parses; required fields pass the ajv schemas in
 * lib/rules.ts; URLs are absolute on the site origin; no personal data.
 */

test(...check("seo.jsonld.parses", "UAT-107 every JSON-LD block parses, uses schema.org, and one @graph per page", async ({ crawler, manifest }) => {
  const problems = await collect(manifest.indexable, async (entry) => {
    const snap = await crawler.snapshot(entry.path);
    if (snap.status !== 200) return `${entry.path}: status ${snap.status}`;
    if (!snap.jsonLd.length) return `${entry.path}: no JSON-LD`;
    const found: string[] = [];
    for (const block of snap.jsonLd) {
      if (block.error) {
        found.push(`${entry.path}: JSON-LD does not parse (${block.error})`);
        continue;
      }
      const ctx = (block.value as { "@context"?: unknown })["@context"];
      if (ctx !== "https://schema.org") found.push(`${entry.path}: @context ${JSON.stringify(ctx)} (want "https://schema.org")`);
    }
    if (snap.jsonLd.length > 1) found.push(`${entry.path}: ${snap.jsonLd.length} JSON-LD blocks (want one @graph)`);
    return found;
  });
  expect(problems).toEqual([]);
}));

test(...check("seo.jsonld.home", "UAT-106 home has Organization (name, url, logo) and WebSite with a SearchAction", async ({ crawler }) => {
  const snap = await crawler.snapshot("/");
  const problems: string[] = [];
  const org = nodesOfType(snap, "Organization");
  const site = nodesOfType(snap, "WebSite");
  if (org.length !== 1) problems.push(`/: ${org.length} Organization nodes (want 1)`);
  else problems.push(...schemaErrors("Organization", org[0]).map((e) => `/: ${e}`));
  if (site.length !== 1) problems.push(`/: ${site.length} WebSite nodes (want 1)`);
  else {
    problems.push(...schemaErrors("WebSite", site[0]).map((e) => `/: ${e}`));
    const target = (site[0].potentialAction as { target?: { urlTemplate?: string } | string } | undefined)?.target;
    const template = typeof target === "string" ? target : target?.urlTemplate ?? "";
    if (!template.startsWith(`${SITE_URL}/search?`) || !template.includes("q={search_term_string}")) {
      problems.push(`/: SearchAction target "${template}" (want ${SITE_URL}/search?q={search_term_string})`);
    }
  }
  expect(problems).toEqual([]);
}));

function breadcrumbProblems(path: string, nodes: JsonLdNode[], canonical: string): string[] {
  const lists = nodes.filter((n) => typesOf(n).includes("BreadcrumbList"));
  if (lists.length !== 1) return [`${path}: ${lists.length} BreadcrumbList nodes (want 1)`];
  const found = schemaErrors("BreadcrumbList", lists[0]).map((e) => `${path}: ${e}`);
  const items = (lists[0].itemListElement as Array<{ position: number; name: string; item?: string | { "@id": string } }>) ?? [];
  items.forEach((it, i) => {
    if (it.position !== i + 1) found.push(`${path}: breadcrumb item ${i} has position ${it.position}`);
    const url = typeof it.item === "string" ? it.item : it.item?.["@id"];
    const last = i === items.length - 1;
    if (!last && (!url || !onSite(url))) found.push(`${path}: breadcrumb "${it.name}" url ${url ?? "(none)"} is not absolute on ${SITE_URL}`);
    if (last && url && url !== canonical) found.push(`${path}: last breadcrumb url ${url} (want none or the canonical ${canonical})`);
  });
  if (items.length < 2) found.push(`${path}: breadcrumb has ${items.length} item(s) (want Home › … › this page)`);
  return found;
}

test(...check("seo.jsonld.breadcrumbs", "UAT-108 BreadcrumbList on every indexable page, matching the visible trail", async ({ crawler, manifest }) => {
  const pages = manifest.indexable.filter((e) => e.kind !== "home");
  const problems = await collect(pages, async (entry) => {
    const snap = await crawler.snapshot(entry.path);
    if (snap.status !== 200) return `${entry.path}: status ${snap.status}`;
    const found = breadcrumbProblems(entry.path, jsonLdNodes(snap), expectedCanonical(entry.path));
    const names = (nodesOfType(snap, "BreadcrumbList")[0]?.itemListElement as Array<{ name: string }> | undefined)?.map((i) => i.name) ?? [];
    if (!snap.breadcrumbTrail.length) found.push(`${entry.path}: no visible breadcrumb trail (nav aria-label="Breadcrumb")`);
    else if (names.length && names.join(" › ") !== snap.breadcrumbTrail.map((t) => t.replace(/[›>/]\s*$/, "").trim()).join(" › ")) {
      found.push(`${entry.path}: visible trail "${snap.breadcrumbTrail.join(" › ")}" differs from BreadcrumbList "${names.join(" › ")}"`);
    }
    return found;
  });
  expect(problems).toEqual([]);
}));

test(...check("seo.jsonld.listing", "UAT-107 listing pages: RealEstateListing + Product with an INR Offer, no street address", async ({ crawler, manifest }) => {
  requireSome("live listing", manifest.listings);
  const problems = await collect(manifest.listings, async (entry) => {
    const snap = await crawler.snapshot(entry.path);
    if (snap.status !== 200) return `${entry.path}: status ${snap.status}`;
    const l = entry.listing!;
    const canonical = expectedCanonical(entry.path);
    const found: string[] = [];
    const rel = nodesOfType(snap, "RealEstateListing");
    const products = nodesOfType(snap, "Product");
    if (rel.length !== 1) found.push(`${entry.path}: ${rel.length} RealEstateListing nodes (want 1)`);
    else {
      found.push(...schemaErrors("RealEstateListing", rel[0]).map((e) => `${entry.path}: ${e}`));
      if (rel[0].url !== canonical) found.push(`${entry.path}: RealEstateListing url ${String(rel[0].url)} (want ${canonical})`);
    }
    if (products.length !== 1) found.push(`${entry.path}: ${products.length} Product nodes (want 1)`);
    else {
      const p = products[0];
      found.push(...schemaErrors("Product", p).map((e) => `${entry.path}: ${e}`));
      const offers = (p.offers ?? {}) as { price?: string | number; availability?: string; url?: string };
      if (offers.price !== undefined && Number(offers.price) !== l.price) found.push(`${entry.path}: offers.price ${offers.price} (want ${l.price})`);
      if (offers.availability && offers.availability !== "https://schema.org/InStock") found.push(`${entry.path}: availability ${offers.availability} (want InStock)`);
      const images = [p.image].flat().filter(Boolean) as string[];
      if (images.some((i) => !/^https?:\/\//.test(i))) found.push(`${entry.path}: Product image not absolute`);
      const geo = p.geo as { latitude?: number; longitude?: number } | undefined;
      for (const v of [geo?.latitude, geo?.longitude]) {
        if (typeof v === "number" && (String(v).split(".")[1]?.length ?? 0) > 3) found.push(`${entry.path}: geo ${v} has more than 3 decimals`);
      }
    }
    const text = JSON.stringify(jsonLdNodes(snap));
    if (l.seller.displayName && text.includes(l.seller.displayName)) found.push(`${entry.path}: JSON-LD contains the seller's name`);
    if (l.addressLine && text.includes(l.addressLine)) found.push(`${entry.path}: JSON-LD contains the street address`);
    if (l.description && l.description.length > 40 && text.includes(l.description.slice(0, 40))) {
      found.push(`${entry.path}: JSON-LD contains the seller's free-text description`);
    }
    return found;
  });
  expect(problems).toEqual([]);
}));

test(...check("seo.jsonld.itemlist", "UAT-109 list pages: ItemList of the organic cards' URLs, in page order", async ({ crawler, manifest }) => {
  const lists = [...manifest.cities, ...manifest.localities, ...manifest.landings];
  requireSome("list page", lists);
  const problems = await collect(lists, async (entry) => {
    const snap = await crawler.snapshot(entry.path);
    if (snap.status !== 200) return `${entry.path}: status ${snap.status}`;
    const itemLists = nodesOfType(snap, "ItemList");
    if (itemLists.length !== 1) return `${entry.path}: ${itemLists.length} ItemList nodes (want 1)`;
    const found = schemaErrors("ItemList", itemLists[0]).map((e) => `${entry.path}: ${e}`);
    const urls = ((itemLists[0].itemListElement as Array<{ url: string; position: number }>) ?? []).map((i) => i.url);
    const visible = listingLinks(snap).organic.map((p) => `${SITE_URL}${p}`);
    if (urls.some((u) => !onSite(u))) found.push(`${entry.path}: ItemList has URLs off ${SITE_URL}`);
    if (JSON.stringify(urls) !== JSON.stringify(visible.slice(0, urls.length)) || urls.length === 0) {
      found.push(`${entry.path}: ItemList [${urls.slice(0, 3).join(", ")}…] (${urls.length}) differs from the visible organic cards [${visible.slice(0, 3).join(", ")}…] (${visible.length})`);
    }
    const promoted = new Set(listingLinks(snap).promoted.map((p) => `${SITE_URL}${p}`));
    const leaked = urls.filter((u) => promoted.has(u) && !visible.includes(u));
    if (leaked.length) found.push(`${entry.path}: promoted-only listings in ItemList: ${leaked.join(", ")}`);
    return found;
  });
  expect(problems).toEqual([]);
}));

test(...check("seo.privacy.public-html", "UAT-107, §7.4 no phone number or email in public HTML, RSC payload, JSON-LD or OG tags (only the Grievance Officer's number on /grievance, DEC-112 a)", async ({ crawler, manifest }) => {
  const problems = await collect(manifest.publicPages, async (entry) => {
    const snap = await crawler.snapshot(entry.path);
    if (snap.status !== 200) return null; // status checks live elsewhere
    return personalData(snap.body, { allowPhones: companyPhonesOn(entry.path) }).map((p) => `${entry.path}: ${p}`);
  });
  expect(problems).toEqual([]);
}));

test(...check("seo.jsonld.script-in-title", "UAT-107 a title containing </script> stays inert in JSON-LD and the page", async ({ crawler, manifest, api }) => {
  const fixtures = (await api.isMock()) ? await api.get<{ named: Record<string, { ref: string; slug: string }> }>("/__fixtures") : null;
  const named = fixtures?.named.scriptTitle;
  if (!named) throw new Error("needs the mock's scriptTitle fixture (a listing titled with </script>)");
  const path = listingPathOf(named);
  const snap = await crawler.snapshot(path);
  const problems: string[] = [];
  if (snap.status !== 200) problems.push(`${path}: status ${snap.status}`);
  if (snap.jsonLd.some((b) => b.error)) problems.push(`${path}: a JSON-LD block does not parse`);
  // The fixture title is "… </script><script>alert(1)</script> …": the injected element must never appear.
  if (/<script[^>]*>\s*alert\(1\)/i.test(snap.body)) problems.push(`${path}: the title's "<script>alert(1)" reaches the HTML unescaped`);
  if (snap.status === 200 && !snap.h1s.length) problems.push(`${path}: no h1 (the page must render the listing to prove anything)`);
  expect(manifest.listings.length).toBeGreaterThan(0);
  expect(problems).toEqual([]);
}));

test(...check("seo.jsonld.single-listing-node", "UAT-160 a listing page with a similar-homes rail still has exactly one RealEstateListing", async ({ crawler, manifest }) => {
  requireSome("live listing", manifest.listings);
  const problems = await collect(manifest.listings, async (entry) => {
    const snap = await crawler.snapshot(entry.path);
    if (snap.status !== 200) return `${entry.path}: status ${snap.status}`;
    const n = nodesOfType(snap, "RealEstateListing").length;
    const p = nodesOfType(snap, "Product").length;
    return n === 1 && p === 1 ? null : `${entry.path}: ${n} RealEstateListing and ${p} Product nodes (want 1 each)`;
  });
  expect(problems).toEqual([]);
}));
