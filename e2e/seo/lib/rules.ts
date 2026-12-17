import Ajv, { type ValidateFunction } from "ajv";

import { IS_PRODUCTION_ENV, LEGAL, SITE_URL } from "../../env";
import { excerpt, findPersonalData } from "../../pii.mjs";
import { pathOf, type RawResponse, type Snapshot } from "./crawler";

/** Shared rules of the SEO suite (test-strategy §2.5, tech-design §3–§5, §7.8 Q-2). */

export const SITE_HOST = new URL(SITE_URL).host;

/** Our own addresses (grievance officer, support) are not personal data: the site host and the DEC-112 mail domain. */
export const COMPANY_EMAIL_DOMAINS = [...new Set([SITE_HOST.replace(/^www\./, ""), LEGAL.mailDomain, "nivas.example", "nivas.in"])];

/** Technology names that must never reach a page (UAT-103; tech-design §3.1). */
export const TECH_NAMES = /\b(elasticsearch|postgres(ql)?|kafka|spring boot|redis|opensearch|flyway)\b/i;

export function robots(snap: RawResponse & { robotsMeta?: string[] }): { noindex: boolean; nofollow: boolean; raw: string } {
  const values = [...(snap.robotsMeta ?? []), (snap.headers["x-robots-tag"] ?? "").toLowerCase()].filter(Boolean);
  const all = values.join(", ");
  return { noindex: /\bnoindex\b|\bnone\b/.test(all), nofollow: /\bnofollow\b|\bnone\b/.test(all), raw: all || "(none)" };
}

/** The canonical a page must declare: SITE_URL + lower-case path, no trailing slash, `?page=N` only for N ≥ 2. */
export function expectedCanonical(path: string, page?: number): string {
  let clean = path.split(/[?#]/)[0].toLowerCase();
  if (clean.length > 1) clean = clean.replace(/\/+$/, "");
  return `${SITE_URL}${clean}${page && page >= 2 ? `?page=${page}` : ""}`;
}

/**
 * An absolute URL in WHATWG form, so equal URLs compare equal: the site root is the same resource as
 * `https://nivas.example` and `https://nivas.example/` (an empty path is "/"). Anything else is unchanged.
 */
export function normalUrl(url: string): string {
  try {
    return new URL(url).href;
  } catch {
    return url;
  }
}

/** Problems with a page's canonical, or [] when it is `expected` (as a URL). */
export function canonicalProblems(snap: Snapshot, expected: string): string[] {
  if (snap.canonicals.length !== 1) return [`${snap.path}: ${snap.canonicals.length} canonical links (want 1)`];
  const href = snap.canonicals[0];
  if (normalUrl(href) !== normalUrl(expected)) return [`${snap.path}: canonical ${href} (want ${expected})`];
  return [];
}

/** Listing paths linked from a page, in document order, organic and promoted apart. */
export function listingLinks(snap: Snapshot): { organic: string[]; promoted: string[] } {
  const organic: string[] = [];
  const promoted: string[] = [];
  for (const a of snap.anchors) {
    let path: string;
    try {
      const url = new URL(a.href, `${SITE_URL}/`);
      if (url.host !== SITE_HOST && !/^\//.test(a.href)) continue;
      path = url.pathname;
    } catch {
      continue;
    }
    if (!/^\/properties\/[^/]+$/.test(path)) continue;
    const list = a.promoted ? promoted : organic;
    if (list[list.length - 1] !== path) list.push(path);
  }
  const dedupe = (list: string[]) => list.filter((p, i) => list.indexOf(p) === i);
  return { organic: dedupe(organic), promoted: dedupe(promoted) };
}

/** Site paths linked from a page (anchors on the site, query kept). */
export function sitePaths(snap: Snapshot): string[] {
  const out: string[] = [];
  for (const a of snap.anchors) {
    try {
      const url = new URL(a.href, `${SITE_URL}/`);
      if (url.host === SITE_HOST || a.href.startsWith("/")) out.push(`${url.pathname}${url.search}`);
    } catch {
      // not a URL
    }
  }
  return out;
}

export type JsonLdNode = Record<string, unknown> & { "@type"?: string | string[] };

/** Every JSON-LD node on a page (top-level objects and `@graph` members). */
export function jsonLdNodes(snap: Snapshot): JsonLdNode[] {
  const nodes: JsonLdNode[] = [];
  const visit = (value: unknown) => {
    if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === "object") {
      const obj = value as JsonLdNode;
      if (Array.isArray(obj["@graph"])) obj["@graph"].forEach(visit);
      else nodes.push(obj);
    }
  };
  for (const block of snap.jsonLd) if (block.value !== undefined) visit(block.value);
  return nodes;
}

export function typesOf(node: JsonLdNode): string[] {
  const t = node["@type"];
  return Array.isArray(t) ? t : t ? [t] : [];
}

export function nodesOfType(snap: Snapshot, type: string): JsonLdNode[] {
  return jsonLdNodes(snap).filter((n) => typesOf(n).includes(type));
}

/** Indian price spellings a page may use for an amount (₹63,500 · 63500 · ₹1.54 Cr · ₹45.5 L). */
export function priceSpellings(amount: number): string[] {
  const trim = (n: number) => String(Number(n.toFixed(2)));
  const out = [String(amount), new Intl.NumberFormat("en-IN").format(amount), new Intl.NumberFormat("en-US").format(amount)];
  if (amount >= 10_000_000) out.push(`${trim(amount / 10_000_000)} Cr`, `${trim(amount / 10_000_000)} crore`);
  if (amount >= 100_000) out.push(`${trim(amount / 100_000)} L`, `${trim(amount / 100_000)} lakh`, `${trim(amount / 100_000)} Lac`);
  return out;
}

export function mentionsPrice(text: string, amount: number): boolean {
  const flat = text.replace(/ /g, " ");
  return priceSpellings(amount).some((s) => flat.includes(s));
}

/** The national digits of a phone number ("+91 80 0000 0000", "918000000000" and "080 0000 0000" all read 8000000000). */
function nationalDigits(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits.replace(/^(91|0)(?=\d{10}$)/, "");
}

/**
 * Personal data in a body: phone numbers and non-company email addresses (e2e/pii.mjs).
 * `allowPhones`: company numbers the page may print, e.g. the Grievance Officer's on /grievance (DEC-112 a);
 * a number matches whatever its spacing or +91 prefix.
 */
export function personalData(text: string, { allowPhones = [] }: { allowPhones?: string[] } = {}): string[] {
  const allowed = new Set(allowPhones.map(nationalDigits));
  return findPersonalData(text, { allowEmailDomains: COMPANY_EMAIL_DOMAINS })
    .filter((hit) => hit.kind !== "phone" || !allowed.has(nationalDigits(hit.value)))
    .map((hit) => `${hit.kind} "${hit.value}" in …${excerpt(text, hit.index)}…`);
}

/** Company numbers a public page may print (DEC-112 a): only the Grievance Officer's, only on /grievance. */
export function companyPhonesOn(path: string): string[] {
  return path === "/grievance" ? [LEGAL.grievancePhone] : [];
}

/** Is an absolute URL on the canonical site origin? */
export function onSite(url: string): boolean {
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.host}` === SITE_URL;
  } catch {
    return false;
  }
}

/** Permanent redirect statuses accepted for moves (never 302/307). */
export const PERMANENT = [301, 308];

export function redirectProblem(res: RawResponse, wantPath: string): string | null {
  if (!PERMANENT.includes(res.status)) return `${res.path}: ${res.status} (want 301/308 → ${wantPath})`;
  const target = res.location ? pathOf(res.location) : "(no Location)";
  if (target !== wantPath) return `${res.path}: ${res.status} → ${target} (want ${wantPath})`;
  return null;
}

export const ENV_ROBOTS_NOTE = IS_PRODUCTION_ENV ? "" : " (non-production build: every page is noindex)";

// -- JSON Schemas for the Google-required fields (tech-design §4.3) ---------------

const absoluteUrl = { type: "string", pattern: "^https?://" };

const schemas = {
  Organization: {
    type: "object",
    required: ["name", "url", "logo"],
    properties: {
      name: { type: "string", minLength: 1 },
      url: absoluteUrl,
      logo: { anyOf: [absoluteUrl, { type: "object", required: ["url"], properties: { url: absoluteUrl } }] },
    },
  },
  WebSite: {
    type: "object",
    required: ["url", "potentialAction"],
    properties: {
      url: absoluteUrl,
      potentialAction: {
        type: "object",
        required: ["@type", "target", "query-input"],
        properties: {
          "@type": { const: "SearchAction" },
          target: {
            anyOf: [
              { type: "string", pattern: "\\{search_term_string\\}" },
              { type: "object", required: ["urlTemplate"], properties: { urlTemplate: { type: "string", pattern: "\\{search_term_string\\}" } } },
            ],
          },
          "query-input": { type: "string", pattern: "search_term_string" },
        },
      },
    },
  },
  BreadcrumbList: {
    type: "object",
    required: ["itemListElement"],
    properties: {
      itemListElement: {
        type: "array",
        minItems: 1,
        items: {
          type: "object",
          required: ["@type", "position", "name"],
          properties: {
            "@type": { const: "ListItem" },
            position: { type: "integer", minimum: 1 },
            name: { type: "string", minLength: 1 },
            item: { anyOf: [absoluteUrl, { type: "object", required: ["@id"] }] },
          },
        },
      },
    },
  },
  ItemList: {
    type: "object",
    required: ["itemListElement"],
    properties: {
      itemListElement: {
        type: "array",
        items: {
          type: "object",
          required: ["@type", "position", "url"],
          properties: { "@type": { const: "ListItem" }, position: { type: "integer", minimum: 1 }, url: absoluteUrl },
        },
      },
    },
  },
  Product: {
    type: "object",
    required: ["name", "image", "offers"],
    properties: {
      name: { type: "string", minLength: 1 },
      image: { anyOf: [absoluteUrl, { type: "array", minItems: 1, items: absoluteUrl }] },
      description: { type: "string" },
      offers: {
        type: "object",
        required: ["@type", "price", "priceCurrency", "availability"],
        properties: {
          "@type": { const: "Offer" },
          price: { anyOf: [{ type: "string", pattern: "^\\d+(\\.\\d{1,2})?$" }, { type: "number" }] },
          priceCurrency: { const: "INR" },
          availability: { type: "string", pattern: "^https?://schema\\.org/" },
        },
      },
      address: { type: "object", not: { required: ["streetAddress"] } },
    },
  },
  RealEstateListing: {
    type: "object",
    required: ["url", "name", "datePosted"],
    properties: { url: absoluteUrl, name: { type: "string", minLength: 1 }, datePosted: { type: "string", minLength: 10 } },
  },
} as const;

const ajv = new Ajv({ allErrors: true, strict: false });
const validators = new Map<string, ValidateFunction>(
  Object.entries(schemas).map(([type, schema]) => [type, ajv.compile(schema)]),
);

/** ajv errors of a node against the schema of `type`, as readable lines. */
export function schemaErrors(type: keyof typeof schemas, node: JsonLdNode): string[] {
  const validate = validators.get(type)!;
  if (validate(node)) return [];
  return (validate.errors ?? []).map((e) => `${type}${e.instancePath} ${e.message}`);
}

/** Runs `fn` over every item and gathers the problems it reports (strings, or [] / null for none). */
export async function collect<T>(items: readonly T[], fn: (item: T) => Promise<string[] | string | null | undefined>): Promise<string[]> {
  const problems: string[] = [];
  for (const item of items) {
    const found = await fn(item);
    if (Array.isArray(found)) problems.push(...found);
    else if (found) problems.push(found);
  }
  return problems;
}

/** A problem when a check has nothing to look at: an empty manifest class is a failure, not a pass. */
export function requireSome(what: string, items: readonly unknown[]): void {
  if (!items.length) throw new Error(`the manifest has no ${what}: the API returned none, so this check proves nothing`);
}
