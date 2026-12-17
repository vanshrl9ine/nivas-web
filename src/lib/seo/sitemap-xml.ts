/**
 * A small sitemap writer (tech-design §5): `<sitemapindex>` and `<urlset>`
 * with optional `<image:image>`. Pure; every value is XML-escaped.
 */

import { publicImageUrl } from "./images";

/** Google's per-file limit; the shards are 10,000, so this is a backstop. */
export const MAX_URLS_PER_SITEMAP = 50_000;
/** At most five photos per listing URL. */
export const MAX_IMAGES_PER_URL = 5;

export const SITEMAP_HEADERS: Readonly<Record<string, string>> = {
  "Content-Type": "application/xml; charset=utf-8",
  "Cache-Control": "public, max-age=900, s-maxage=3600",
};

/** The child files `/sitemaps/{file}` serves. */
export type SitemapFile =
  | { kind: "static" | "cities" | "localities" | "landings" }
  | { kind: "listings"; shard: number };

const FILE_PATTERN = /^(static|cities|localities|landings|listings-(0|[1-9][0-9]{0,5}))\.xml$/;

/** Parses `static.xml`, `listings-3.xml`, ...; anything else is null (404). */
export function parseSitemapFile(file: string): SitemapFile | null {
  const match = FILE_PATTERN.exec(file);
  if (!match) return null;
  if (match[2] !== undefined) return { kind: "listings", shard: Number(match[2]) };
  return { kind: match[1] as "static" | "cities" | "localities" | "landings" };
}

export function sitemapFileName(file: SitemapFile): string {
  return file.kind === "listings" ? `listings-${file.shard}.xml` : `${file.kind}.xml`;
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** A W3C datetime, or null when the value is not a real date (then no `<lastmod>`). */
export function lastmodOf(value: string | null | undefined): string | null {
  if (!value) return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

/** The later of two lastmods (either may be missing). */
export function laterOf(a: string | null | undefined, b: string | null | undefined): string | null {
  const x = lastmodOf(a);
  const y = lastmodOf(b);
  if (!x) return y;
  if (!y) return x;
  return x > y ? x : y;
}

export interface SitemapUrl {
  /** Absolute URL. */
  loc: string;
  lastmod?: string | null;
  /** Absolute image URLs; at most five are written. */
  images?: string[];
}

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n';

export function urlsetXml(urls: readonly SitemapUrl[]): string {
  const withImages = urls.some((url) => (url.images ?? []).length > 0);
  const open = withImages
    ? '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">'
    : '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">';
  const body = urls.slice(0, MAX_URLS_PER_SITEMAP).map((url) => {
    const lastmod = lastmodOf(url.lastmod);
    const images = (url.images ?? [])
      .map((image) => publicImageUrl(image))
      .filter((image): image is string => image !== null && /^https?:\/\//i.test(image))
      .slice(0, MAX_IMAGES_PER_URL)
      .map((image) => `<image:image><image:loc>${escapeXml(image)}</image:loc></image:image>`)
      .join("");
    return `<url><loc>${escapeXml(url.loc)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ""}${images}</url>`;
  });
  return `${XML_HEAD}${open}\n${body.join("\n")}${body.length ? "\n" : ""}</urlset>\n`;
}

export function sitemapIndexXml(entries: readonly { loc: string; lastmod?: string | null }[]): string {
  const body = entries.map((entry) => {
    const lastmod = lastmodOf(entry.lastmod);
    return `<sitemap><loc>${escapeXml(entry.loc)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ""}</sitemap>`;
  });
  return `${XML_HEAD}<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body.join("\n")}${body.length ? "\n" : ""}</sitemapindex>\n`;
}
