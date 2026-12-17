import { API_URL } from "../env";
import { check, expect, test } from "../fixtures/test";

/**
 * Two API behaviours the pages lean on, checked against whatever API the run
 * points at (the mock, or the real stack after the RC redeploy with
 * E2E_API_URL set to the gateway). Both were live findings fixed for RC
 * (DEC-108 c, e): the home feeds the home and city pages revalidate answer 304
 * to a conditional request, and a search 400 names its parameter with a code
 * the web can branch on (§3.0.1).
 */

const HOMES = ["/api/v1/home", "/api/v1/home/bengaluru"];

test(...check("seo.api.home-etag", "DEC-108 e, W3-QA1-BE2-3: /api/v1/home and /api/v1/home/{city} send a strong ETag and Last-Modified; If-None-Match, or If-Modified-Since alone, answers 304 with no body and the same Cache-Control", async ({ request }) => {
  const problems: string[] = [];
  for (const path of HOMES) {
    const first = await request.get(`${API_URL}${path}`);
    if (first.status() !== 200) {
      problems.push(`${path}: ${first.status()}, expected 200`);
      continue;
    }
    const etag = first.headers()["etag"] ?? "";
    const lastModified = first.headers()["last-modified"] ?? "";
    const cacheControl = first.headers()["cache-control"] ?? "";
    if (!/^"[^"]+"$/.test(etag)) problems.push(`${path}: ETag ${JSON.stringify(etag)} is not a strong (unprefixed, quoted) ETag`);
    if (!lastModified || Number.isNaN(Date.parse(lastModified))) problems.push(`${path}: Last-Modified ${JSON.stringify(lastModified)}`);
    if (!/\bpublic\b/.test(cacheControl) || !/max-age=\d+/.test(cacheControl)) problems.push(`${path}: Cache-Control ${JSON.stringify(cacheControl)}`);

    const conditional = [
      ["If-None-Match", etag],
      ["If-Modified-Since", lastModified],
    ] as const;
    for (const [header, value] of conditional) {
      if (!value) continue;
      const again = await request.get(`${API_URL}${path}`, { headers: { [header]: value } });
      const body = await again.body();
      if (again.status() !== 304) problems.push(`${path} with ${header}: ${again.status()}, expected 304`);
      else {
        if (body.length) problems.push(`${path} with ${header}: a 304 with a ${body.length}-byte body`);
        if ((again.headers()["cache-control"] ?? "") !== cacheControl) {
          problems.push(`${path} with ${header}: Cache-Control ${JSON.stringify(again.headers()["cache-control"])}, the 200 had ${JSON.stringify(cacheControl)}`);
        }
      }
    }
    const stale = await request.get(`${API_URL}${path}`, { headers: { "If-None-Match": '"home-not-this-one"' } });
    if (stale.status() !== 200) problems.push(`${path} with another ETag: ${stale.status()}, expected 200`);
  }
  expect(problems).toEqual([]);
}));

test(...check("seo.api.search-field-codes", "DEC-108 c, W3-QA1-BE2-1, §3.0.1: a search 400 about one parameter is invalid_parameter and names it in errors[] with field, code and message", async ({ request }) => {
  const cases: Array<[string, string]> = [
    ["/api/v1/search?city=bengaluru&minPrice=50000&maxPrice=10000", "minPrice"],
    [`/api/v1/search/promoted?surfaces=SIMILAR_RAIL,SEARCH_TOP&forListing=${crypto.randomUUID()}`, "surfaces"],
    ["/api/v1/search/promoted?surfaces=SEARCH_TOP&listingType=RENT&city=bengaluru&furnishing=FURNISHED", "furnishing"],
  ];
  const problems: string[] = [];
  for (const [path, field] of cases) {
    const res = await request.get(`${API_URL}${path}`);
    const body = (await res.json().catch(() => ({}))) as { code?: string; errors?: Array<{ field?: string; code?: string; message?: string }> };
    if (res.status() !== 400) problems.push(`${path}: ${res.status()}, expected 400`);
    if (body.code !== "invalid_parameter") problems.push(`${path}: code ${JSON.stringify(body.code)}, expected invalid_parameter`);
    const errors = body.errors ?? [];
    if (!errors.some((e) => e.field === field)) problems.push(`${path}: no field error on ${field} (${JSON.stringify(errors)})`);
    for (const e of errors) {
      if (!e.code || !e.message) problems.push(`${path}: field error ${JSON.stringify(e)} lacks a code or a message`);
    }
  }
  expect(problems).toEqual([]);
}));
