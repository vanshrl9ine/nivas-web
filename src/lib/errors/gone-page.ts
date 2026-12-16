/**
 * The page for a listing that was published and has closed (HTTP 410,
 * DEC-02), rendered by the proxy before any React runs (fe1's
 * `src/lib/seo/gone-response.ts` adds the status and headers).
 *
 * Self-contained HTML: inline styles and an inline logo, no scripts, no
 * external requests, so it works under the CSP and costs one round trip.
 * Every value from the API is escaped, and slugs that are not plain slugs are
 * not linked at all. No seller data, and no promotion (PL-11).
 *
 * It points the visitor at the closest live alternatives: the matching landing
 * in the same locality (or city), the locality and city hubs, and search.
 */

import type { GoneInfo } from "@/lib/api/types-seo";
import type { PropertyType } from "@/lib/api/types";
import type { FacetBhk, FacetGroup } from "@/lib/seo/facets";
import { cityPath, landingPath, localityPath } from "@/lib/seo/urls";

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ESCAPES[char]);
}

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** The slug, lower-cased, when it is a plain slug; otherwise null (never linked). */
function slugOrNull(value: unknown): string | null {
  const slug = typeof value === "string" ? value.trim().toLowerCase() : "";
  return SLUG.test(slug) ? slug : null;
}

/** "navi-mumbai" -> "Navi Mumbai". */
function placeName(slug: string): string {
  return slug
    .split("-")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The landing group a property type is listed under (§3.19). */
const GROUP_BY_TYPE: Record<PropertyType, FacetGroup> = {
  APARTMENT: "flats",
  PENTHOUSE: "flats",
  INDEPENDENT_HOUSE: "independent-houses",
  VILLA: "villas",
  STUDIO: "studio-apartments",
  PLOT: "plots",
  OFFICE: "office-spaces",
  SHOP: "shops",
};

/** Words for the group in link text: "2 BHK flats", "villas". */
const GROUP_WORDS: Record<FacetGroup, string> = {
  flats: "flats",
  "independent-houses": "independent houses",
  villas: "villas",
  "studio-apartments": "studio apartments",
  plots: "plots",
  "office-spaces": "office spaces",
  shops: "shops",
  properties: "homes",
};

const BHK_GROUPS: readonly FacetGroup[] = ["flats", "independent-houses", "villas"];

function facetBhk(bedrooms: number | null | undefined): FacetBhk | null {
  if (typeof bedrooms !== "number" || !Number.isFinite(bedrooms) || bedrooms < 1) return null;
  return Math.min(4, Math.floor(bedrooms)) as FacetBhk;
}

function closedLine(info: GoneInfo): string {
  switch (info.status) {
    case "RENTED":
      return "It has been rented out.";
    case "SOLD":
      return "It has been sold.";
    default:
      return "The seller has taken it off Nivas.";
  }
}

export interface GoneLink {
  href: string;
  text: string;
}

/** The live pages to offer instead, closest first. */
export function goneLinks(info: GoneInfo): GoneLink[] {
  const city = slugOrNull(info.citySlug);
  const locality = city ? slugOrNull(info.localityUrlSlug) : null;
  const forRent = info.listingType === "RENT";
  const links: GoneLink[] = [];

  if (city) {
    const group: FacetGroup = GROUP_BY_TYPE[info.propertyType] ?? "properties";
    const bedrooms = BHK_GROUPS.includes(group) ? facetBhk(info.bedrooms) : null;
    const landing = landingPath({
      listingType: forRent ? "RENT" : "SALE",
      group,
      bedrooms,
      citySlug: city,
      localityUrlSlug: locality,
    });
    if (landing) {
      const what = `${bedrooms ? `${bedrooms}${bedrooms === 4 ? "+" : ""} BHK ` : ""}${GROUP_WORDS[group]}`;
      const where = placeName(locality ?? city);
      links.push({
        href: landing,
        text: `${capitalise(what)} for ${forRent ? "rent" : "sale"} in ${where}`,
      });
    }
    if (locality) {
      links.push({ href: localityPath(city, locality), text: `All homes in ${placeName(locality)}` });
    }
    links.push({ href: cityPath(city), text: `Homes in ${placeName(city)}` });
  }

  const query = new URLSearchParams();
  if (city) query.set("city", city);
  query.set("listingType", forRent ? "RENT" : "SALE");
  links.push({
    href: `/search?${query}`,
    text: forRent ? "Search homes to rent" : "Search homes to buy",
  });
  return links;
}

/** The building mark from the site header, inline so the page loads nothing. */
const LOGO =
  '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
  'stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
  '<path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/>' +
  '<path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/><path d="M10 6h4"/><path d="M10 10h4"/>' +
  '<path d="M10 14h4"/><path d="M10 18h4"/></svg>';

export function renderGonePage(info: GoneInfo): string {
  const items = goneLinks(info)
    .map((link) => `<li><a href="${escapeHtml(link.href)}">${escapeHtml(link.text)}</a></li>`)
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>This home is no longer available — Nivas</title>
<style>
*{box-sizing:border-box}
body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#0a0a0a;background:#fff;line-height:1.5}
header{border-bottom:1px solid #e5e5e5}
.bar{max-width:72rem;margin:0 auto;padding:0 16px;min-height:56px;display:flex;align-items:center;gap:16px;flex-wrap:wrap}
.brand{display:inline-flex;align-items:center;gap:8px;font-weight:600;font-size:18px;color:#0a0a0a;text-decoration:none}
main{max-width:40rem;margin:0 auto;padding:48px 16px 64px}
.tag{display:inline-block;font-size:13px;font-weight:500;color:#404040;background:#f5f5f5;border-radius:999px;padding:2px 10px;margin:0 0 16px}
h1{font-size:28px;line-height:1.2;margin:0 0 12px}
p{color:#525252;margin:0 0 24px}
ul{list-style:none;padding:0;margin:0 0 32px;display:grid;gap:8px}
li a{display:block;padding:12px 16px;border:1px solid #e5e5e5;border-radius:10px;color:#1d4ed8;font-weight:500;text-decoration:none}
li a:hover,li a:focus-visible{border-color:#1d4ed8;text-decoration:underline}
a:focus-visible{outline:2px solid #1d4ed8;outline-offset:2px}
footer{border-top:1px solid #e5e5e5;color:#525252;font-size:14px}
footer .bar{padding:16px}
footer a{color:#404040}
</style>
</head>
<body>
<header><div class="bar"><a class="brand" href="/">${LOGO}<span>Nivas</span></a></div></header>
<main>
<span class="tag">No longer listed</span>
<h1>This home is no longer available</h1>
<p>${escapeHtml(closedLine(info))} These pages show similar homes you can still see.</p>
<ul>${items}</ul>
<p><a href="/">Go to the Nivas home page</a></p>
</main>
<footer><div class="bar"><span>© Nivas</span><a href="/safety">Safety tips</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a></div></footer>
</body>
</html>`;
}
