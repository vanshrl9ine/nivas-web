import type { SeoListingDetail } from "@/lib/api/types-seo";

import { absoluteUrl, siteUrl } from "./urls";

/**
 * Structured data builders (tech-design §4). Each page emits one `@graph`
 * through `<JsonLd data={graph(...)} />`.
 *
 * Inputs are the typed SEO API responses and page text, so a builder can't see
 * seller contact data. Never pass seller names, phones, emails, street addresses
 * or agent RERA numbers in (T-23).
 *
 * Wave 0 (FE1-00): the signatures are final. `organization`, `webSite`,
 * `breadcrumbs`, `itemList` and `faqPage` are complete; `listingGraph` is a
 * minimal stub that FE1-07 fills in.
 */

export type JsonLdValue = string | number | boolean | null | JsonLdNode | JsonLdValue[];

export interface JsonLdNode {
  "@type"?: string | string[];
  "@id"?: string;
  [key: string]: JsonLdValue | undefined;
}

export interface JsonLdGraph {
  "@context": "https://schema.org";
  "@graph": JsonLdNode[];
}

/** Joins nodes (and arrays of nodes) into one graph; nulls are skipped. */
export function graph(...nodes: (JsonLdNode | JsonLdNode[] | null | undefined)[]): JsonLdGraph {
  return {
    "@context": "https://schema.org",
    "@graph": nodes.flat().filter((node): node is JsonLdNode => node != null),
  };
}

/** Comma-separated `NIVAS_SOCIAL_URLS` for `Organization.sameAs`. */
function socialUrls(): string[] {
  return (process.env.NIVAS_SOCIAL_URLS ?? "")
    .split(",")
    .map((url) => url.trim())
    .filter((url) => /^https:\/\//.test(url));
}

/** Home page only. */
export function organization(): JsonLdNode {
  const site = siteUrl();
  const sameAs = socialUrls();
  return {
    "@type": "Organization",
    "@id": `${site}/#org`,
    name: "Nivas",
    url: `${site}/`,
    logo: { "@type": "ImageObject", url: `${site}/brand/logo-512.png`, width: 512, height: 512 },
    ...(sameAs.length > 0 ? { sameAs } : {}),
  };
}

/** Home page only. */
export function webSite(): JsonLdNode {
  const site = siteUrl();
  return {
    "@type": "WebSite",
    "@id": `${site}/#website`,
    url: `${site}/`,
    name: "Nivas",
    inLanguage: "en-IN",
    publisher: { "@id": `${site}/#org` },
    potentialAction: {
      "@type": "SearchAction",
      target: { "@type": "EntryPoint", urlTemplate: `${site}/search?q={search_term_string}` },
      "query-input": "required name=search_term_string",
    },
  };
}

/** One crumb. Every crumb but the last carries a site path; the last is the current page. */
export interface BreadcrumbItem {
  name: string;
  path?: string;
}

/** BreadcrumbList for every indexable page: Home › City › Locality › page. */
export function breadcrumbs(items: BreadcrumbItem[], id?: string): JsonLdNode {
  return {
    "@type": "BreadcrumbList",
    ...(id ? { "@id": id } : {}),
    itemListElement: items.map((item, index) => {
      const last = index === items.length - 1;
      return {
        "@type": "ListItem",
        position: index + 1,
        name: item.name,
        ...(!last && item.path ? { item: absoluteUrl(item.path) } : {}),
      };
    }),
  };
}

/** Summary ItemList of listing URLs (organic results on this page only, never promoted). */
export function itemList(paths: string[]): JsonLdNode {
  return {
    "@type": "ItemList",
    itemListOrder: "https://schema.org/ItemListUnordered",
    numberOfItems: paths.length,
    itemListElement: paths.map((path, index) => ({
      "@type": "ListItem",
      position: index + 1,
      url: absoluteUrl(path),
    })),
  };
}

/** A visible question and its visible answer; the JSON-LD text must equal the page text. */
export interface FaqEntry {
  question: string;
  answer: string;
}

/** FAQPage, only where real FAQs are on the page. */
export function faqPage(qa: FaqEntry[]): JsonLdNode {
  return {
    "@type": "FAQPage",
    mainEntity: qa.map((entry) => ({
      "@type": "Question",
      name: entry.question,
      acceptedAnswer: { "@type": "Answer", text: entry.answer },
    })),
  };
}

/**
 * The listing page's nodes: RealEstateListing, the Product/home with its Offer,
 * and the breadcrumb (tech-design §4.2). `path` is the canonical listing path.
 *
 * Stub (FE1-00): returns the RealEstateListing node only. FE1-07 adds the
 * Product/Offer node, geo and amenities.
 */
export function listingGraph(listing: SeoListingDetail, path: string): JsonLdNode[] {
  const url = absoluteUrl(path);
  return [
    {
      "@type": "RealEstateListing",
      "@id": `${url}#listing`,
      url,
      ...(listing.publishedAt ? { datePosted: listing.publishedAt } : {}),
      ...(listing.updatedAt ? { dateModified: listing.updatedAt } : {}),
      inLanguage: "en-IN",
    },
  ];
}

/**
 * JSON for a `<script type="application/ld+json">`. `<` and the JS line
 * separators are escaped, so a title containing `</script>` stays inert.
 */
export function serializeJsonLd(data: JsonLdGraph | JsonLdNode): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}
