import type { APIResponse } from "@playwright/test";

import { BASE_URL, REVALIDATE_KEY } from "../env";
import { check, expect, test } from "../fixtures/test";

/**
 * DEC-111: `POST /api/internal/revalidate` with `X-Nivas-Revalidate-Key` is the
 * post-deploy warm-up. To anyone without the key it must look like a missing
 * page: no key, a wrong key, the key somewhere else than its header, or any
 * other method all answer the same 404, never cached and never indexed, so the
 * route can't be found by probing or used to make the site re-render pages.
 *
 * When the run knows the website's key (E2E_REVALIDATE_KEY, CI and the gate),
 * the check also sends it with the wrong methods and once correctly by POST.
 */

const ROUTE = "/api/internal/revalidate";
const HEADER = "X-Nivas-Revalidate-Key";

async function closed(label: string, res: APIResponse, problems: string[]): Promise<void> {
  const body = await res.text();
  const headers = res.headers();
  if (res.status() !== 404) problems.push(`${label}: ${res.status()}, expected 404`);
  if (headers["cache-control"] !== "no-store") problems.push(`${label}: Cache-Control ${JSON.stringify(headers["cache-control"])}, expected "no-store"`);
  if (!/\bnoindex\b/.test(headers["x-robots-tag"] ?? "")) problems.push(`${label}: X-Robots-Tag ${JSON.stringify(headers["x-robots-tag"])}, expected noindex`);
  if (headers["allow"]) problems.push(`${label}: an Allow header (${headers["allow"]}) shows the route exists`);
  if (/revalidat/i.test(body)) problems.push(`${label}: the body mentions revalidation: ${JSON.stringify(body.slice(0, 120))}`);
}

test(...check("seo.revalidate.closed", "DEC-111: /api/internal/revalidate answers 404 (no-store, noindex) with no key, a wrong key, the key outside its header, or any method but POST", async ({ request }) => {
  const url = `${BASE_URL}${ROUTE}`;
  const wrong = `e2e-wrong-${crypto.randomUUID()}${crypto.randomUUID()}`;
  const problems: string[] = [];

  await closed("POST with no key", await request.post(url, { maxRedirects: 0 }), problems);
  await closed("POST with an empty key", await request.post(url, { headers: { [HEADER]: "" }, maxRedirects: 0 }), problems);
  await closed("POST with a wrong key", await request.post(url, { headers: { [HEADER]: wrong }, maxRedirects: 0 }), problems);
  await closed("GET with no key", await request.get(url, { maxRedirects: 0 }), problems);
  await closed("GET with a wrong key", await request.get(url, { headers: { [HEADER]: wrong }, maxRedirects: 0 }), problems);

  if (REVALIDATE_KEY) {
    const key = REVALIDATE_KEY;
    const nearly = key.slice(0, -1) + (key.endsWith("x") ? "y" : "x");
    await closed("POST with the key's last character changed", await request.post(url, { headers: { [HEADER]: nearly }, maxRedirects: 0 }), problems);
    await closed("POST with the key plus one character", await request.post(url, { headers: { [HEADER]: `${key}x` }, maxRedirects: 0 }), problems);
    await closed("POST with the key in the query string", await request.post(`${url}?key=${encodeURIComponent(key)}`, { maxRedirects: 0 }), problems);
    await closed("POST with the key as a bearer token", await request.post(url, { headers: { Authorization: `Bearer ${key}` }, maxRedirects: 0 }), problems);
    for (const method of ["GET", "HEAD", "PUT", "PATCH", "DELETE", "OPTIONS"]) {
      await closed(`${method} with the right key`, await request.fetch(url, { method, headers: { [HEADER]: key }, maxRedirects: 0 }), problems);
    }

    // The one open door: the right key by POST names "/" and every city home, and is still no-store and noindex.
    const ok = await request.post(url, { headers: { [HEADER]: key }, maxRedirects: 0 });
    const headers = ok.headers();
    if (ok.status() !== 200) problems.push(`POST with the right key: ${ok.status()}, expected 200`);
    else {
      const body = (await ok.json().catch(() => null)) as { revalidated?: unknown } | null;
      const paths = Array.isArray(body?.revalidated) ? (body.revalidated as unknown[]) : [];
      if (!paths.includes("/")) problems.push(`POST with the right key: revalidated ${JSON.stringify(body?.revalidated)} has no "/"`);
      if (!paths.some((p) => typeof p === "string" && /^\/city\/[a-z0-9-]+$/.test(p))) problems.push(`POST with the right key: revalidated ${JSON.stringify(body?.revalidated)} has no city home`);
      const bad = paths.filter((p) => typeof p !== "string" || !(p === "/" || /^\/city\/[a-z0-9-]+$/.test(p)));
      if (bad.length) problems.push(`POST with the right key: unexpected paths ${JSON.stringify(bad)}`);
    }
    if (headers["cache-control"] !== "no-store") problems.push(`POST with the right key: Cache-Control ${JSON.stringify(headers["cache-control"])}, expected "no-store"`);
    if (!/\bnoindex\b/.test(headers["x-robots-tag"] ?? "")) problems.push(`POST with the right key: X-Robots-Tag ${JSON.stringify(headers["x-robots-tag"])}, expected noindex`);
  } else {
    test.info().annotations.push({ type: "note", description: "E2E_REVALIDATE_KEY unset: only the keyless and wrong-key 404s were checked" });
  }
  expect(problems).toEqual([]);
}));
