import type { GoneInfo } from "@/lib/api/types-seo";

/**
 * LOCAL STUB, written by fe1 in FE1-00 so the proxy's 410 helper
 * (`src/lib/seo/gone-response.ts`) compiles in wave 0. fe2 owns this file
 * (FE2-00 stub, FE2-02 branded page). At integration, take fe2's version.
 *
 * Contract (backlog §1.4): `renderGonePage(info: GoneInfo): string` returns
 * escaped, self-contained HTML with no seller data.
 */
export function renderGonePage(info: GoneInfo): string {
  const city = escapeHtml(info.citySlug);
  return `<!doctype html><html lang="en-IN"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>This home is no longer available | Nivas</title></head><body><h1>This home is no longer available</h1><p><a href="/city/${city}">More homes in this city</a> · <a href="/search">Search homes</a></p></body></html>`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
