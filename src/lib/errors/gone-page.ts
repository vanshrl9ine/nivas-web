/**
 * The page for a listing that was published and has closed (HTTP 410,
 * DEC-02), rendered by the proxy before any React runs.
 *
 * Self-contained HTML: inline styles, no scripts, no external requests. Every
 * value from the API is escaped. No seller data, and no promotion (PL-11).
 * FE2-02 brands it and links the locality landing through fe1's URL module.
 */

import type { ListingGoneResponse } from "@/lib/api/types";

/** The 410 body from `GET /seo/listings/{ref}` (§3.2). */
export type GoneInfo = ListingGoneResponse;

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

/** "navi-mumbai" -> "Navi Mumbai". */
function placeName(slug: string): string {
  return slug
    .split("-")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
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

export function renderGonePage(info: GoneInfo): string {
  const city = String(info.citySlug ?? "");
  const locality = info.localityUrlSlug ? String(info.localityUrlSlug) : null;
  const cityPath = `/city/${encodeURIComponent(city)}`;
  const forRent = info.listingType === "RENT";

  const links: { href: string; text: string }[] = [];
  if (locality) {
    links.push({
      href: `${cityPath}/${encodeURIComponent(locality)}`,
      text: `More homes in ${placeName(locality)}`,
    });
  }
  links.push({ href: cityPath, text: `Homes in ${placeName(city)}` });
  links.push({
    href: `/search?city=${encodeURIComponent(city)}&listingType=${forRent ? "RENT" : "SALE"}`,
    text: forRent ? "Search homes to rent" : "Search homes to buy",
  });

  const items = links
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
body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#111827;background:#fff}
header{border-bottom:1px solid #e5e7eb;padding:16px}
header a{font-weight:700;font-size:20px;color:#111827;text-decoration:none}
main{max-width:640px;margin:0 auto;padding:48px 16px}
h1{font-size:28px;margin:0 0 12px}
p{color:#4b5563;margin:0 0 24px}
ul{list-style:none;padding:0;margin:0}
li{margin:0 0 12px}
li a{color:#1d4ed8}
</style>
</head>
<body>
<header><a href="/">Nivas</a></header>
<main>
<h1>This home is no longer available</h1>
<p>${escapeHtml(closedLine(info))} Here are similar homes you can still see.</p>
<ul>${items}</ul>
</main>
</body>
</html>`;
}
