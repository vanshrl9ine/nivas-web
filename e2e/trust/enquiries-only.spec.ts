import { runTitle } from "../fixtures/run";
import { check, expect, test } from "../fixtures/test";
import { createRunAccount, dismissConsent, PROMOTED_MARKS, signInWithEmail } from "../fixtures/ui";

/**
 * F-46 enquiries only and conquest opt-out, web side (QA2-K, FE2-29; proposed
 * row UAT-240): the seeded listing whose seller chose "Enquiries only" and
 * opted out of other homes' ads. A verified seeker gets no reveal control on
 * the card or the mobile bar and no call or WhatsApp action, can still send
 * an enquiry that reaches the seller, and the similar-homes rail carries no
 * promoted home. The seller (`owner2`) is only read; the enquiry is from a
 * run account.
 */

const MOCK_OTP = "123456";
const showPhone = /show (phone )?number|show phone/i;
const CONTACT_ACTIONS = "a[href^='tel:'], a[href*='wa.me/'], [data-contact-action='call'], [data-contact-action='whatsapp']";

test(...check("trust.enquiries-only.listing", "UAT-240 web: an \"Enquiries only\" listing offers a verified seeker no Show phone, call or WhatsApp, takes an enquiry that reaches the seller, and its similar rail has no promoted home (conquest opt-out)", async ({ page, api, mock }) => {
  const { named } = await mock.fixtures();
  const listing = named.enquiryOnly;
  const seeker = await createRunAccount(api, "SEEKER", "enquiries-only");
  const mobile = `97${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
  await api.post("/auth/me/phone/request", { phone: mobile }, { bearer: seeker.token });
  await api.post("/auth/me/phone/verify", { phone: mobile, code: MOCK_OTP }, { bearer: seeker.token });
  await signInWithEmail(page, seeker.email, seeker.password, `/properties/${listing.id}`);
  await dismissConsent(page);

  const card = page.locator("#contact");
  await expect(card.getByText(/contact the (owner|agent)/i).first()).toBeVisible();
  const problems: string[] = [];
  if (await card.getByRole("button", { name: showPhone }).count()) problems.push("contact card: offers Show phone number");
  const bar = page.locator("[data-sticky-contact-bar]");
  if (await bar.getByRole("button", { name: showPhone, includeHidden: true }).count()) problems.push("mobile contact bar: offers Show phone");
  if (await page.locator(CONTACT_ACTIONS).count()) problems.push("a call or WhatsApp action on the page");

  const rail = page.locator("section[aria-labelledby='similar-homes']");
  if (await rail.count()) {
    await rail.scrollIntoViewIfNeeded();
    const promoted = await rail.locator(`${PROMOTED_MARKS}, [data-promoted-chip]`).count();
    if (promoted) problems.push(`the similar rail has ${promoted} promoted card(s) on a conquest opt-out listing`);
  }

  const name = runTitle("enquiries-only enquiry");
  const form = card.getByRole("form", { name: /message|enquir/i }).first();
  await form.getByLabel(/your name/i).fill(name);
  await form.getByLabel(/^email/i).fill(seeker.email);
  await form.getByLabel(/mobile|phone/i).first().fill(mobile);
  await form.getByRole("textbox", { name: /^message/i }).fill(`${name}: is it still available?`);
  await form.getByRole("button", { name: /send|contact the (owner|agent)/i }).first().click();
  await expect(card.getByText(/enquiry sent/i).first()).toBeVisible();
  const leads = JSON.stringify(await api.get("/leads", { as: "owner2", params: { size: 100 } }));
  if (!leads.includes(name)) problems.push("the enquiry is not in the seller's leads");
  expect(problems).toEqual([]);
}));
