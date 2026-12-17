import { PAID_PLANS } from "../env";
import { createRunListing } from "../fixtures/hostile";
import { check, expect, test } from "../fixtures/test";
import { createRunAccount, dismissConsent, signInWithEmail } from "../fixtures/ui";

/**
 * Seller states from the senior PM UAT (DEC-112 c, DEC-113 c; fe2-to-qa2 "DEC-112 / senior PM UAT" #3):
 * a full plan says how to publish another and, with paid plans off, never "upgrade" (PM-SELLER-05, -01);
 * a closed listing's form is read-only (PM-SELLER-11); the edit route names a missing listing and someone
 * else's apart (PM-SELLER-13). Each test uses its own run accounts.
 */

const UPGRADE = /upgrade|bigger plan|buy a plan/i;

test(...check("journey.owner.plan-full", "PM-SELLER-05, DEC-112 c a full free plan shows [data-plan-full] on Plans and the new-listing form: close a listing to publish another, never \"upgrade\" while paid plans are off", async ({ page, api }) => {
  const owner = await createRunAccount(api, "OWNER", "plan-full");
  await createRunListing(api, owner.token, "plan full");
  const problems: string[] = [];

  await signInWithEmail(page, owner.email, owner.password, "/dashboard/plans");
  await dismissConsent(page);
  const onPlans = page.locator("[data-plan-full]").first();
  await expect(onPlans).toBeVisible({ timeout: 15_000 });
  const plansText = await onPlans.innerText();
  if (!/close a listing to publish another/i.test(plansText)) problems.push(`Plans: "${plansText}" does not say to close a listing`);
  if (!PAID_PLANS && UPGRADE.test(plansText)) problems.push(`Plans: "${plansText}" offers an upgrade with paid plans off`);
  const cta = page.getByRole("link", { name: "Close a listing to publish another" });
  if ((await cta.count()) === 0) problems.push('Plans: no "Close a listing to publish another" link');
  else if ((await cta.first().getAttribute("href")) !== "/dashboard") problems.push(`Plans: the CTA goes to ${await cta.first().getAttribute("href")} (want /dashboard)`);

  await page.goto("/dashboard/listings/new");
  const onForm = page.locator("[data-plan-full]").first();
  await expect(onForm).toBeVisible({ timeout: 15_000 });
  const formText = await onForm.innerText();
  if (!/your plan is full/i.test(formText)) problems.push(`form: "${formText}" has no "Your plan is full"`);
  if (!PAID_PLANS && UPGRADE.test(formText)) problems.push(`form: "${formText}" offers an upgrade with paid plans off`);
  expect(problems).toEqual([]);
}));

test(...check("journey.owner.closed-read-only", "PM-SELLER-11 a closed listing's page has h1 \"Closed listing\", [data-read-only], every form control and Select disabled (a click opens no listbox) and no save or publish button", async ({ page, api }) => {
  const owner = await createRunAccount(api, "OWNER", "closed-read-only");
  const listing = await createRunListing(api, owner.token, "closed read only");
  await api.json("PATCH", `/properties/${listing.id}/status`, { bearer: owner.token, data: { status: "RENTED", reason: "RENTED" } });

  await signInWithEmail(page, owner.email, owner.password, `/dashboard/listings/${listing.id}`);
  await dismissConsent(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Closed listing", { timeout: 15_000 });
  await expect(page.locator("[data-read-only]")).toBeVisible();
  const form = page.locator("main form").filter({ has: page.locator("[data-read-only]") }).first();
  const enabled = await form.locator("input, select, textarea, button[role=combobox], [role=combobox]").evaluateAll((els) =>
    els
      .filter((el) => el.getAttribute("type") !== "hidden" && !(el as HTMLInputElement).disabled && !el.closest("fieldset:disabled") && el.getAttribute("aria-disabled") !== "true")
      .map((el) => el.getAttribute("name") || el.getAttribute("id") || el.getAttribute("aria-label") || el.tagName.toLowerCase()),
  );
  expect(enabled, "enabled controls on a closed listing's form").toEqual([]);
  // RC-WEB-CORRECTNESS-2 (fe2 b49a9db): the Selects are disabled too, so a click opens no list.
  const listingType = form.locator("#listing-type");
  await expect(listingType).toBeDisabled();
  await listingType.click({ force: true });
  await page.waitForTimeout(500);
  await expect(page.getByRole("listbox"), "a closed listing's Select opens no listbox").toHaveCount(0);
  await expect(form.getByRole("button", { name: /save|publish/i })).toHaveCount(0);
}));

test(...check("journey.owner.edit-errors", "PM-SELLER-13 the edit route says \"Listing not found\" for an unknown id and \"That isn't your listing\" for someone else's", async ({ page, api }) => {
  const other = await createRunAccount(api, "OWNER", "edit-errors-other");
  const theirs = await createRunListing(api, other.token, "someone else's");
  const owner = await createRunAccount(api, "OWNER", "edit-errors");

  await signInWithEmail(page, owner.email, owner.password, `/dashboard/listings/${crypto.randomUUID()}`);
  await dismissConsent(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Listing not found", { timeout: 15_000 });

  await page.goto(`/dashboard/listings/${theirs.id}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("That isn't your listing", { timeout: 15_000 });
}));
