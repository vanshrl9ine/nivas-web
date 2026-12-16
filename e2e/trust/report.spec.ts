import type { Page } from "@playwright/test";

import { BASE_URL } from "../env";
import type { Api } from "../fixtures/api";
import { createRunListing, type RunListing } from "../fixtures/hostile";
import { check, expect, test } from "../fixtures/test";
import { createRunAccount, dismissConsent } from "../fixtures/ui";

/**
 * Reporting a listing (QA2-K, F-24, FE2-10): the dialog a signed-out visitor
 * fills in, what reaches the admin queue and analytics, the dialog's keyboard
 * behaviour, the repeat and rate-limit answers, and the auto-hide after three
 * verified reporters. Every report is of a listing the run published, so the
 * shared fixtures never collect reports.
 */

/** The seven reasons as the dialog shows them (§3.13), in order. */
const REASONS = [
  /already rented or sold/i,
  /price is wrong/i,
  /photos or location are wrong/i,
  /agent is posing as the owner/i,
  /money before a visit/i,
  /offensive or discriminatory/i,
  /something else/i,
];
const FRAUD = /money before a visit/i;
const THANKS = "Thanks. Our team reviews reports within 24 hours.";
const MOCK_OTP = "123456";

async function runListing(api: Api, what: string): Promise<RunListing> {
  const owner = await createRunAccount(api, "OWNER", "reported");
  return createRunListing(api, owner.token, what);
}

async function openReport(page: Page) {
  await page.getByRole("button", { name: "Report this listing" }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  return dialog;
}

interface ReportRow { ref: string; reason: string; details: string | null; status: string; signedIn: boolean }

async function reportsOf(api: Api, ref: string): Promise<ReportRow[]> {
  const body = await api.get<{ content: ReportRow[] }>("/admin/listing-reports", { as: "admin" });
  return body.content.filter((r) => r.ref === ref);
}

test(...check("trust.report.flow", "UAT-211 a signed-out visitor reports a listing: seven reasons, a 500-character counter, the confirmation with the grievance link; the report is OPEN and analytics has the reason only", async ({ page, api, dataLayer }) => {
  const listing = await runListing(api, "reported flat");
  await page.goto(listing.path);
  await dismissConsent(page);
  const dialog = await openReport(page);

  const problems: string[] = [];
  const radios = dialog.getByRole("radio");
  const count = await radios.count();
  if (count !== REASONS.length) problems.push(`${count} reasons, expected ${REASONS.length}`);
  for (const [i, reason] of REASONS.entries()) {
    const label = (await dialog.locator("label").filter({ has: page.getByRole("radio") }).nth(i).innerText().catch(() => "")).trim();
    if (!reason.test(label)) problems.push(`reason ${i + 1} reads "${label}", expected ${reason}`);
  }
  const details = dialog.getByRole("textbox", { name: /details/i });
  if ((await details.getAttribute("maxlength")) !== "500") problems.push("the details box does not stop at 500 characters");
  if (!(await dialog.getByText("0/500").isVisible())) problems.push('no "0/500" counter');
  if (!(await dialog.getByText(/the seller isn['’]t told who reported it/i).isVisible())) problems.push("no consent line about how the report is used");
  expect(problems).toEqual([]);

  const text = "Asked for a deposit.";
  expect(text).toHaveLength(20);
  await dialog.getByRole("radio", { name: FRAUD }).check();
  await details.fill(text);
  await expect(dialog.getByText("20/500")).toBeVisible();
  await dialog.getByRole("button", { name: "Send report" }).click();

  await expect(dialog.getByRole("heading", { name: "Report sent" })).toBeVisible();
  await expect(dialog.getByText(THANKS)).toBeVisible();
  await expect(dialog.getByRole("link", { name: /grievance/i })).toHaveAttribute("href", "/grievance");
  await expect(dialog.getByRole("link", { name: /safety tips/i })).toBeVisible();

  const rows = await reportsOf(api, listing.ref);
  expect(rows, "one report in the admin queue").toHaveLength(1);
  expect(rows[0]).toMatchObject({ reason: "FRAUD_ADVANCE_PAYMENT", details: text, status: "OPEN", signedIn: false });

  const [event] = await dataLayer.waitFor("report_listing");
  expect(event.params).toMatchObject({ listing_id: listing.id, reason: "FRAUD_ADVANCE_PAYMENT" });
  const sent = JSON.stringify(await dataLayer.events());
  expect(sent.includes(text), "the details text never goes to analytics").toBe(false);
}));

test(...check("trust.report.dialog-a11y", "UAT-213 the report dialog opens from the keyboard, is aria-modal, keeps focus inside, and Escape closes it and returns focus to its button", async ({ page, api }) => {
  const listing = await runListing(api, "report dialog keyboard");
  await page.goto(listing.path);
  await dismissConsent(page);
  const button = page.getByRole("button", { name: "Report this listing" }).first();
  await button.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();

  const problems: string[] = [];
  if ((await dialog.getAttribute("aria-modal")) !== "true") problems.push(`aria-modal is "${await dialog.getAttribute("aria-modal")}", not "true"`);
  if (!(await dialog.getAttribute("aria-labelledby"))) problems.push("the dialog has no accessible name (aria-labelledby)");
  const focusInside = () => page.evaluate(() => Boolean(document.activeElement?.closest("[role=dialog]")));
  await expect.poll(focusInside, { message: "focus moves into the dialog" }).toBe(true);
  for (let i = 0; i < 16; i += 1) {
    await page.keyboard.press(i % 5 === 4 ? "Shift+Tab" : "Tab");
    if (!(await focusInside())) {
      const where = await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 120) ?? "nothing");
      problems.push(`after ${i + 1} Tab presses focus left the dialog: ${where}`);
      break;
    }
  }
  // A reason can be chosen from the keyboard (arrow keys move within the radio group).
  await dialog.getByRole("radio").first().focus();
  await page.keyboard.press("Space");
  if (!(await dialog.getByRole("radio").first().isChecked())) problems.push("Space does not choose the focused reason");

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect.poll(() => page.evaluate(() => document.activeElement?.textContent?.trim() ?? ""), {
    message: "focus returns to the Report button",
  }).toBe("Report this listing");
  expect(problems).toEqual([]);
}));

test(...check("trust.report.repeat-and-limit", "UAT-212 web: a second report from the same browser reads \"You've already reported this listing\"; over the rate limit the 429 is readable", async ({ page, api, scenario }) => {
  const listing = await runListing(api, "reported twice");
  await page.goto(listing.path);
  await dismissConsent(page);

  const send = async () => {
    const dialog = await openReport(page);
    await dialog.getByRole("radio", { name: /price is wrong/i }).check();
    await dialog.getByRole("button", { name: "Send report" }).click();
    return dialog;
  };
  const first = await send();
  await expect(first.getByRole("heading", { name: "Report sent" })).toBeVisible();
  await first.getByRole("button", { name: "Done" }).click();
  await expect(first).toBeHidden();

  const second = await send();
  await expect(second.getByText("You've already reported this listing. Our team is looking at it.")).toBeVisible();
  await second.getByRole("button", { name: "Cancel" }).click();
  expect(await reportsOf(api, listing.ref), "the repeat added no report").toHaveLength(1);

  await scenario({ reports: `rate-limited@${listing.id}` });
  const third = await send();
  await expect(third.getByText("You've sent a lot of reports. Please try again later.")).toBeVisible();
}));

async function inSearch(api: Api, ref: string): Promise<boolean> {
  const body = await api.get<{ results: { content: Array<{ ref: string }> } }>("/search", {
    params: { city: "hyderabad", listingType: "RENT", sort: "NEWEST", size: 100 },
  });
  return body.results.content.some((c) => c.ref === ref);
}

test(...check("trust.report.auto-hide", "UAT-212 web: after reports from three verified seekers the listing's URL answers 404 and it leaves search", async ({ api, request }, testInfo) => {
  testInfo.setTimeout(120_000);
  const listing = await runListing(api, "reported by three");
  const url = `${BASE_URL}${listing.path}`;
  expect((await request.get(url, { maxRedirects: 0 })).status(), "live before the reports").toBe(200);
  expect(await inSearch(api, listing.ref), "in search before the reports").toBe(true);
  for (let i = 0; i < 3; i += 1) {
    const seeker = await createRunAccount(api, "SEEKER", `reporter-${i}`);
    const mobile = `97${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
    await api.post("/auth/me/phone/request", { phone: mobile }, { bearer: seeker.token });
    await api.post("/auth/me/phone/verify", { phone: mobile, code: MOCK_OTP }, { bearer: seeker.token });
    await api.post(`/properties/${listing.id}/reports`, { reason: "FRAUD_ADVANCE_PAYMENT" }, { bearer: seeker.token });
  }
  // The proxy keeps a LIVE answer for 60 s (§1.5); UAT-212 allows 60 s.
  await expect.poll(async () => (await request.get(url, { maxRedirects: 0 })).status(), {
    message: `${listing.path} after three verified reports`, timeout: 75_000, intervals: [5_000],
  }).toBe(404);
  expect(await inSearch(api, listing.ref), "the hidden listing is not in search").toBe(false);
}));
