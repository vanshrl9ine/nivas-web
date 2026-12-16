import { ACCOUNTS } from "../fixtures/accounts";
import { check, expect, test } from "../fixtures/test";
import { dismissConsent, emailField, personalDataOnPage, signInWithEmail } from "../fixtures/ui";
import { phonePattern } from "../pii.mjs";

/**
 * Contact journeys (QA2-D `contact.spec.ts`, FE2-03 on the FE1-04 detail page):
 * no seller phone for anonymous visitors, sign-in before "Show phone number",
 * the reveal for a seeker with a verified phone, owner/agent wording, and a
 * lead-form placeholder that is not a usable number.
 */

const showPhone = /show (phone )?number|show phone/i;

test(...check("journey.contact.anonymous-no-phone", "UAT-011 anonymous visitors see no seller phone or email anywhere on the page", async ({ page, mock }) => {
  const { named } = await mock.fixtures();
  const problems: string[] = [];
  for (const key of ["liveRentOwnerPrivate", "liveRentAgentPublic"]) {
    await page.goto(`/properties/${named[key].id}`);
    await dismissConsent(page);
    await page.getByRole("heading", { level: 1 }).first().waitFor();
    for (const found of await personalDataOnPage(page)) problems.push(`${key}: ${found}`);
    const tel = await page.locator("a[href^='tel:'], a[href*='wa.me']").count();
    if (tel) problems.push(`${key}: ${tel} tel:/WhatsApp link(s) for an anonymous visitor`);
  }
  expect(problems).toEqual([]);
}));

test(...check("journey.contact.show-number-signs-in", "UAT-011 \"Show phone number\" sends an anonymous visitor to sign in and back", async ({ page, mock }) => {
  const { named } = await mock.fixtures();
  await page.goto(`/properties/${named.liveRentOwnerPrivate.id}`);
  await dismissConsent(page);
  const listingPath = new URL(page.url()).pathname;
  await page.getByRole("button", { name: showPhone }).or(page.getByRole("link", { name: showPhone })).first().click();
  await expect(page).toHaveURL(/\/login\?/);
  expect(new URL(page.url()).searchParams.get("next"), "next= is the listing").toBe(listingPath);
}));

test(...check("journey.contact.reveal", "UAT-011 a seeker with a verified phone reveals the number: tel: and WhatsApp links", async ({ page, mock }) => {
  const { named } = await mock.fixtures();
  const seeker = ACCOUNTS.seeker;
  await signInWithEmail(page, seeker.email!, seeker.password, `/properties/${named.liveRentOwnerPrivate.id}`);
  await page.getByRole("button", { name: showPhone }).first().click();
  const tel = page.locator("a[href^='tel:']").first();
  await expect(tel).toBeVisible();
  const href = (await tel.getAttribute("href")) ?? "";
  expect(phonePattern().test(href.replace(/^tel:/, "")), `tel: link "${href}" is a mobile number`).toBe(true);
  await expect(page.locator("a[href*='wa.me']").first()).toBeVisible();
}));

test(...check("journey.contact.agent-wording", "UAT-012, UAT-061 an agent's listing says \"Contact the agent\" with an Agent badge; an owner's says \"Contact the owner\"", async ({ page, mock }) => {
  const { named } = await mock.fixtures();
  const problems: string[] = [];
  await page.goto(`/properties/${named.liveRentAgentPublic.id}`);
  await dismissConsent(page);
  if (!(await page.getByText(/contact the agent/i).first().isVisible().catch(() => false))) problems.push('agent listing: no "Contact the agent"');
  if (!(await page.getByText(/^\s*agent\s*$/i).first().isVisible().catch(() => false))) problems.push("agent listing: no Agent badge");
  await page.goto(`/properties/${named.liveRentOwnerPrivate.id}`);
  if (!(await page.getByText(/contact the owner/i).first().isVisible().catch(() => false))) problems.push('owner listing: no "Contact the owner"');
  expect(problems).toEqual([]);
}));

test(...check("journey.contact.placeholder", "UAT-015 the lead form's phone placeholder is not a full number someone could dial", async ({ page, mock }) => {
  const { named } = await mock.fixtures();
  await page.goto(`/properties/${named.liveRentOwnerPrivate.id}`);
  await dismissConsent(page);
  const phone = page.getByLabel(/phone|mobile/i).first();
  await phone.waitFor();
  const placeholder = (await phone.getAttribute("placeholder")) ?? "";
  // FE2-03: "98765 43210" next to a fixed +91, never a complete international number.
  expect(placeholder, `placeholder "${placeholder}"`).not.toMatch(/^\+?91[\s-]?\d{5}[\s-]?\d{5}$/);
  expect(placeholder.replace(/\D/g, "").length, `placeholder "${placeholder}" has at most 10 digits`).toBeLessThanOrEqual(10);
}));

test(...check("journey.contact.save-signed-out", "UAT-013 \"Sign in to save\" goes to /login?next= the listing and comes back after sign-in", async ({ page, mock }) => {
  const { named } = await mock.fixtures();
  await page.goto(`/properties/${named.liveRentOwnerPrivate.id}`);
  await dismissConsent(page);
  const listingPath = new URL(page.url()).pathname;
  await page.getByRole("link", { name: /sign in to save/i }).or(page.getByRole("button", { name: /sign in to save|save/i })).first().click();
  await expect(page).toHaveURL(/\/login\?/);
  expect(new URL(page.url()).searchParams.get("next")).toBe(listingPath);
  const seeker = ACCOUNTS.seeker;
  await emailField(page).fill(seeker.email!);
  await page.getByLabel(/^password$/i).fill(seeker.password);
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await expect(page).toHaveURL((url) => url.pathname === listingPath);
}));
