import { API_URL } from "../env";
import { ACCOUNTS } from "../fixtures/accounts";
import type { Api } from "../fixtures/api";
import { runTitle } from "../fixtures/run";
import { check, expect, test } from "../fixtures/test";
import { createRunAccount, dismissConsent, emailField, personalDataOnPage, signInWithEmail } from "../fixtures/ui";
import { phonePattern } from "../pii.mjs";

/**
 * Contact journeys (QA2-D `contact.spec.ts`, FE2-03 on the FE1-04 detail page):
 * no seller phone for anonymous visitors, sign-in before "Show phone number",
 * the reveal for a seeker with a verified phone, the reveal after verifying
 * inline, owner/agent wording, a lead-form placeholder that is not a usable
 * number, and a seller whose own phone is not verified (DEC-64, UAT-239).
 * Every reveal that should succeed is of a seller with a verified phone.
 */

const showPhone = /show (phone )?number|show phone/i;
/** The mock's fixed SMS code (any code on a real stack comes from its SMS stub instead). */
const MOCK_OTP = "123456";

/** A 10-digit mobile for an account the run creates; 97… so it never meets a seeded number. */
function runMobile(): string {
  return `97${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
}

/** Gives a run account a verified phone through the API (`/auth/me/phone`, §3.7). */
async function verifyPhone(api: Api, token: string, mobile = runMobile()): Promise<string> {
  await api.post("/auth/me/phone/request", { phone: mobile }, { bearer: token });
  await api.post("/auth/me/phone/verify", { phone: mobile, code: MOCK_OTP }, { bearer: token });
  return `+91${mobile}`;
}

/** DEC-64 (c): the copy where the "Show phone number" button would be. */
const UNVERIFIED_SELLER_COPY =
  /This (owner|agent) hasn['’]t verified their number yet, so it isn['’]t shown\. Send a message below and they['’]ll get back to you\./;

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

test(...check("journey.contact.reveal-after-verify", "UAT-011 a signed-in seeker without a verified phone verifies it inline, then sees the number", async ({ page, mock, api }) => {
  const { named } = await mock.fixtures();
  const seeker = await createRunAccount(api, "SEEKER", "reveal-after-verify");
  await signInWithEmail(page, seeker.email, seeker.password, `/properties/${named.liveRentOwnerPrivate.id}`);
  await dismissConsent(page);
  const card = page.locator("#contact");
  await card.getByRole("button", { name: showPhone }).first().click();
  // FE2-03: the inline step asks for the seeker's own mobile, then the SMS code, then shows the number.
  await card.getByLabel(/your mobile number/i).fill(runMobile());
  await card.getByRole("button", { name: /send code/i }).click();
  await card.getByLabel(/code/i).first().fill(MOCK_OTP);
  await card.getByRole("button", { name: /verify/i }).first().click();
  const tel = card.locator("a[href^='tel:']").first();
  await expect(tel).toBeVisible();
  const href = (await tel.getAttribute("href")) ?? "";
  expect(phonePattern().test(href.replace(/^tel:/, "")), `tel: link "${href}" is a mobile number`).toBe(true);
  const me = await api.get<{ phoneVerified: boolean }>("/auth/me", { bearer: seeker.token });
  expect(me.phoneVerified, "the seeker's phone is verified after the inline step").toBe(true);
}));

test(...check("journey.contact.unverified-seller", "UAT-239 an unverified seller's listing has no Show-phone control on the card or the mobile bar, says why, and takes an enquiry that reaches the seller", async ({ page, mock, api }) => {
  const { named } = await mock.fixtures();
  const listing = named.unverifiedSeller;
  const seeker = await createRunAccount(api, "SEEKER", "unverified-seller");
  const mobile = runMobile();
  await verifyPhone(api, seeker.token, mobile);
  await signInWithEmail(page, seeker.email, seeker.password, `/properties/${listing.id}`);
  await dismissConsent(page);
  const card = page.locator("#contact");
  await expect(card.getByText(/contact the (owner|agent)/i).first()).toBeVisible();
  const problems: string[] = [];
  if (!(await card.getByText(UNVERIFIED_SELLER_COPY).first().isVisible().catch(() => false))) {
    problems.push(`contact card: no "This owner hasn't verified their number yet…" copy (DEC-64 c)`);
  }
  if (await card.getByRole("button", { name: showPhone }).count()) problems.push("contact card: offers Show phone number");
  const bar = page.locator("[data-sticky-contact-bar]");
  if (await bar.getByRole("button", { name: showPhone, includeHidden: true }).count()) problems.push("mobile contact bar: offers Show phone");
  if (await page.locator("a[href^='tel:'], a[href*='wa.me']").count()) problems.push("a tel:/WhatsApp link on the page");

  // The enquiry is the way to reach this seller, and it lands in their leads.
  const name = runTitle("unverified-seller enquiry");
  const form = card.getByRole("form", { name: /message|enquir/i }).first();
  await form.getByLabel(/your name/i).fill(name);
  await form.getByLabel(/^email/i).fill(seeker.email);
  await form.getByLabel(/mobile|phone/i).first().fill(mobile);
  await form.getByRole("textbox", { name: /^message/i }).fill(`${name}: is it still available?`);
  await form.getByRole("button", { name: /send|contact the (owner|agent)/i }).first().click();
  await expect(card.getByText(/enquiry sent/i).first()).toBeVisible();
  const crm = JSON.stringify(await api.get("/leads", { as: "owner-unverified", params: { size: 50 } }));
  if (!crm.includes(name)) problems.push("the enquiry is not in the seller's leads");
  expect(problems).toEqual([]);
}));

test(...check("journey.contact.unverified-seller-api", "UAT-239 reveal of an unverified seller is 403 with no lead or quota; once the seller verifies, the reveal works", async ({ api, mock }) => {
  const { named } = await mock.fixtures();
  const seeker = await createRunAccount(api, "SEEKER", "unverified-seller-api");
  await verifyPhone(api, seeker.token);
  const reveal = (id: string) => api.fetch("POST", `/properties/${id}/contact-reveal`, { bearer: seeker.token, data: {} });
  const since = new Date().toISOString();

  const refused = await reveal(named.unverifiedSeller.id);
  expect(refused.status(), "reveal of the seeded unverified seller").toBe(403);
  const body = (await refused.json()) as Record<string, unknown>;
  expect(body.code).toBe("seller_enquiries_only");
  expect(body.phone ?? body.address ?? body.whatsappUrl, "no number, address or WhatsApp link").toBeUndefined();
  expect(await mock.recorded("reveal", since), "no reveal record, so no lead and no quota used").toEqual([]);
  const mine = JSON.stringify(await api.get("/me/enquiries", { bearer: seeker.token }));
  expect(mine, "no enquiry recorded for the refused reveal").not.toContain(named.unverifiedSeller.ref);

  // A seller the run creates without a phone: refused until they verify, then shown at once (DEC-64 d).
  const owner = await createRunAccount(api, "OWNER", "unverified-seller-owner");
  const created = await api.post<{ id: string }>("/properties", {
    title: runTitle("2 BHK flat of a seller who verifies later"),
    description: "Two bedrooms and two bathrooms; posted by the e2e run before its seller verified a phone.",
    listingType: "RENT",
    propertyType: "APARTMENT",
    price: 36000,
    bedrooms: 2,
    bathrooms: 2,
    carpetAreaSqft: 880,
    city: "Hyderabad",
    localitySlug: "hyderabad-madhapur",
    state: "Telangana",
    latitude: 17.448,
    longitude: 78.391,
    images: [{ url: `${API_URL}/__img/b1r2k0a1/1.jpg` }],
  }, { bearer: owner.token });
  await api.json("PATCH", `/properties/${created.id}/status`, { bearer: owner.token, data: { status: "ACTIVE" } });
  const before = await reveal(created.id);
  expect(before.status(), "reveal before the seller verifies").toBe(403);
  expect(((await before.json()) as { code?: string }).code).toBe("seller_enquiries_only");
  const sellerPhone = await verifyPhone(api, owner.token);
  const after = await reveal(created.id);
  expect(after.status(), "reveal after the seller verifies").toBe(200);
  expect(((await after.json()) as { phone?: string }).phone).toBe(sellerPhone);
}));
