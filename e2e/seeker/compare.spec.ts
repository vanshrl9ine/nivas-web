import { check, expect, test } from "../fixtures/test";
import { dismissConsent } from "../fixtures/ui";

/**
 * DEC-112 b, DEC-114 a, PM-SEEKER-01: /compare shows only the rows it knows, each in readable words. No
 * "Verified" row (DEC-05: nothing on the site claims a check that isn't made) and no raw true, false, null or
 * undefined in a cell, whatever the API sends. The page is checked as the API serves it, then with the
 * compare answer widened in the browser to rows the backend no longer sends (a "Verified" row, an unknown
 * row, raw booleans in a known row): the web's whitelist must drop or neutralise all of them.
 */

const RAW = /^(true|false|null|undefined|NaN)$/i;

async function tableProblems(page: import("@playwright/test").Page, label: string): Promise<string[]> {
  const table = page.locator("main table").first();
  await expect(table, `${label}: the compare table`).toBeVisible({ timeout: 15_000 });
  const problems: string[] = [];
  const rowHeads = await table.locator("tbody th[scope=row]").allInnerTexts();
  if (rowHeads.length < 5) problems.push(`${label}: only ${rowHeads.length} rows (${rowHeads.join(", ")})`);
  for (const head of rowHeads) {
    if (/verif/i.test(head)) problems.push(`${label}: a "${head.trim()}" row`);
    if (/parking lot level|internal/i.test(head)) problems.push(`${label}: an unknown API row "${head.trim()}"`);
  }
  for (const cell of await table.locator("td").allInnerTexts()) {
    if (RAW.test(cell.trim())) problems.push(`${label}: a cell reads "${cell.trim()}"`);
  }
  if (/\bverified\b/i.test(await table.innerText())) problems.push(`${label}: the table says "verified"`);
  return problems;
}

test(...check("seeker.compare.rows", "DEC-112 b, DEC-114 a, PM-SEEKER-01 /compare has no \"Verified\" row and no raw true/false/null value, even when the API sends them", async ({ page, mock }) => {
  const { named } = await mock.fixtures();
  const url = `/compare?ids=${named.liveRentOwnerPrivate.ref},${named.liveRentAgentPublic.ref}`;
  const problems: string[] = [];

  await page.goto(url);
  await dismissConsent(page);
  problems.push(...(await tableProblems(page, "as served")));

  let widened = 0;
  await page.route(/\/api\/v1\/compare(\?|$)/, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { listings: unknown[]; rows: Array<{ label: string; values: unknown[]; differs: boolean }> };
    const n = body.listings.length;
    const pick = (a: unknown, b: unknown) => Array.from({ length: n }, (_, i) => (i % 2 ? b : a));
    body.rows.push(
      { label: "Verified", values: pick("true", "false"), differs: true },
      { label: "Owner verified", values: pick("Yes", "No"), differs: true },
      { label: "Parking lot level (internal)", values: pick("B2", "B1"), differs: true },
      { label: "Facing", values: pick("true", "null"), differs: true },
      { label: "Bathrooms", values: pick("false", "undefined"), differs: true },
    );
    widened += 1;
    await route.fulfill({ response, json: body });
  });
  await page.goto(url);
  await expect.poll(() => widened, { message: "the compare request was widened" }).toBeGreaterThan(0);
  problems.push(...(await tableProblems(page, "with extra API rows")));
  expect(problems).toEqual([]);
}));
