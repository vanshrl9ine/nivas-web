import { API_URL, BASE_URL } from "../env";
import { ACCOUNTS } from "../fixtures/accounts";
import type { Api } from "../fixtures/api";
import { runEmail, runTitle } from "../fixtures/run";
import { check, expect, test } from "../fixtures/test";
import { createRunAccount, dismissConsent, signInWithEmail } from "../fixtures/ui";
import { findPersonalData } from "../pii.mjs";

/**
 * Account, money and analytics journeys (QA2-K, first part) on FE2-23…26: the
 * email verification and email-preferences pages, notification toggles,
 * deleting an account, the invoice PDF, the seller zero state, and one capture
 * of the dataLayer across a reveal, an enquiry and a search for a phone
 * number (W1-QA2-3, DEC-58). Every account that changes is one the run
 * created; the demo owner is only read.
 */

const MOCK_OTP = "123456";

function runMobile(): string {
  return `97${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
}

async function me(api: Api, token: string) {
  return api.get<{ id: string; email: string | null; emailVerified: boolean; phoneVerified: boolean }>("/auth/me", { bearer: token });
}

test(...check("journey.account.verify-email", "UAT-224 the verification link's page confirms a new email with a button, never on the link's GET", async ({ page, api, mock }) => {
  const user = await createRunAccount(api, "SEEKER", "verify-email");
  const since = new Date().toISOString();
  const newEmail = runEmail("verify-email-new");
  await api.post("/auth/me/email", { email: newEmail }, { bearer: user.token });
  const sent = await mock.recorded<{ token: string }>("email-verify", since);
  const token = sent.map((s) => s.token).find((t) => t.endsWith(Buffer.from(newEmail).toString("base64url")));
  expect(token, "the mock recorded the verification link").toBeTruthy();

  await page.goto(`/account/verify-email?t=${encodeURIComponent(token!)}`);
  await dismissConsent(page);
  const confirm = page.getByRole("button", { name: /confirm email/i });
  await expect(confirm).toBeVisible();
  // DEC-16: opening the link changes nothing; only the button does.
  expect((await me(api, user.token)).email, "the GET alone did not change the email").toBe(user.email);
  await confirm.click();
  await expect(page.getByRole("status").filter({ hasText: /email confirmed/i })).toBeVisible();
  const after = await me(api, user.token);
  expect(after.email).toBe(newEmail);
  expect(after.emailVerified).toBe(true);
}));

test(...check("journey.account.email-preferences", "UAT-228 an email's \"turn off these emails\" link works signed out, with a button, and the toggle reads off", async ({ page, api }) => {
  const user = await createRunAccount(api, "SEEKER", "email-prefs");
  const { id } = await me(api, user.token);
  const { token } = await api.get<{ token: string }>("/__tokens", { params: { purpose: "unsub", category: "LISTING_UPDATES", user: id } });
  await page.goto(`/account/email-preferences?t=${encodeURIComponent(token)}`);
  await dismissConsent(page);
  const off = page.getByRole("button", { name: /turn off these emails/i });
  await expect(off).toBeVisible();
  await off.click();
  await expect(page.getByText(/done\. you won['’]t get these emails any more\./i)).toBeVisible();
  const prefs = await api.get<{ categories: Array<{ key: string; email: boolean | null }> }>("/notifications/preferences", { bearer: user.token });
  expect(prefs.categories.find((c) => c.key === "LISTING_UPDATES")?.email).toBe(false);
}));

test(...check("journey.account.notification-toggles", "UAT-228 \"Listing updates\" email off persists; locked rows are disabled; \"Tips and offers\" is off by default", async ({ page, api }) => {
  const user = await createRunAccount(api, "OWNER", "toggles");
  await signInWithEmail(page, user.email, user.password, "/account");
  await dismissConsent(page);
  const listingUpdates = page.getByRole("checkbox", { name: "Listing updates by email" });
  await expect(listingUpdates).toBeChecked();
  const problems: string[] = [];
  if (await page.getByRole("checkbox", { name: "Tips and offers by email" }).isChecked()) problems.push("Tips and offers by email is on by default");
  for (const locked of ["Security by email", "Payments and receipts by email"]) {
    if (!(await page.getByRole("checkbox", { name: locked }).isDisabled())) problems.push(`${locked} can be changed (locked row)`);
  }
  await listingUpdates.click();
  await expect(listingUpdates).not.toBeChecked();
  await expect.poll(async () => {
    const prefs = await api.get<{ categories: Array<{ key: string; email: boolean | null }> }>("/notifications/preferences", { bearer: user.token });
    return prefs.categories.find((c) => c.key === "LISTING_UPDATES")?.email;
  }, { message: "the change is saved" }).toBe(false);
  await page.reload();
  await expect(page.getByRole("checkbox", { name: "Listing updates by email" })).not.toBeChecked();
  expect(problems).toEqual([]);
}));

test(...check("journey.account.delete", "UAT-226 deleting an account: typed confirmation and password, signed out, its listing answers 410, sign-in fails", async ({ page, api, request }) => {
  const owner = await createRunAccount(api, "OWNER", "delete-me");
  const created = await api.post<{ id: string }>("/properties", {
    title: runTitle("2 BHK flat of an account that is deleted"),
    description: "Two bedrooms and two bathrooms; its owner deletes the account in the e2e run.",
    listingType: "RENT",
    propertyType: "APARTMENT",
    price: 33000,
    bedrooms: 2,
    bathrooms: 2,
    carpetAreaSqft: 850,
    city: "Hyderabad",
    localitySlug: "hyderabad-gachibowli",
    state: "Telangana",
    latitude: 17.44,
    longitude: 78.35,
    images: [{ url: `${API_URL}/__img/b1r2k0a1/1.jpg` }],
  }, { bearer: owner.token });
  await api.json("PATCH", `/properties/${created.id}/status`, { bearer: owner.token, data: { status: "ACTIVE" } });
  const mine = await api.get<{ content: Array<{ id: string; ref: string; slug: string }> }>("/properties/mine", { bearer: owner.token, params: { size: 100 } });
  const live = mine.content.find((l) => l.id === created.id)!;

  await signInWithEmail(page, owner.email, owner.password, "/account");
  await dismissConsent(page);
  await page.getByRole("button", { name: /delete my account/i }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/current password/i).fill(owner.password);
  const remove = dialog.getByRole("button", { name: /^delete account$/i });
  await dialog.locator("#delete-confirm").fill("DELETE");
  await remove.click();
  await expect(page.getByRole("link", { name: /^sign in$/i }).or(page.getByRole("button", { name: /^sign in$/i })).first()).toBeVisible();

  const login = await api.fetch("POST", "/auth/login", { data: { email: owner.email, password: owner.password } });
  expect(login.status(), "sign-in after deletion").toBe(401);
  const res = await request.get(`${BASE_URL}/properties/${live.slug}-${live.ref}`, { maxRedirects: 0 });
  expect(res.status(), "the deleted seller's listing").toBe(410);
}));

test(...check("journey.account.invoice-pdf", "UAT-230 the buyer downloads a paid order's invoice as a PDF", async ({ page, mock }) => {
  const { orders } = await mock.fixtures<{ orders: Array<{ id: string; buyer: string; status: string }> }>();
  const order = orders.find((o) => o.buyer === "owner" && o.status === "PAID");
  expect(order, "the mock has a paid order of the demo owner").toBeTruthy();
  const owner = ACCOUNTS.owner;
  await signInWithEmail(page, owner.email!, owner.password, `/dashboard/orders/${order!.id}`);
  await dismissConsent(page);
  const button = page.getByRole("button", { name: /download pdf/i });
  await expect(button).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
  expect(download.suggestedFilename()).toMatch(/^invoice-.+\.pdf$/);
  const file = await download.createReadStream();
  const head = await new Promise<string>((resolve, reject) => {
    file.once("data", (chunk) => resolve(Buffer.from(chunk).subarray(0, 5).toString("latin1")));
    file.once("error", reject);
  });
  expect(head, "the file is a PDF").toBe("%PDF-");
}));

test(...check("journey.owner.zero-state", "UAT-232 a new owner's dashboard shows \"Post your first property — free\", and its button starts a listing with source dashboard_zero", async ({ page, api, dataLayer }) => {
  const owner = await createRunAccount(api, "OWNER", "zero-state");
  await signInWithEmail(page, owner.email, owner.password, "/dashboard");
  await dismissConsent(page);
  const zero = page.locator("[data-seller-zero-state]");
  await expect(zero.getByRole("heading", { name: /post your first property — free/i })).toBeVisible();
  await expect(page.getByText(/nothing here yet/i)).toHaveCount(0);
  await zero.getByRole("link", { name: /post your property — free/i }).click();
  await expect(page).toHaveURL(/\/dashboard\/listings\/new\?source=dashboard_zero/);
  const started = await dataLayer.waitFor("post_listing_start");
  expect(started[0].params).toEqual({ source: "dashboard_zero" });
}));

test(...check("journey.analytics.no-personal-data", "UAT-234, DEC-58 a reveal, an enquiry and a search for a phone number put no phone, email or search text in the dataLayer", async ({ page, api, mock, dataLayer }) => {
  const { named } = await mock.fixtures();
  const seeker = await createRunAccount(api, "SEEKER", "analytics");
  const mobile = runMobile();
  await api.post("/auth/me/phone/request", { phone: mobile }, { bearer: seeker.token });
  await api.post("/auth/me/phone/verify", { phone: mobile, code: MOCK_OTP }, { bearer: seeker.token });
  const captured: unknown[] = [];

  // A reveal and an enquiry on one listing page (its seller's phone is verified).
  await signInWithEmail(page, seeker.email, seeker.password, `/properties/${named.liveRentOwnerPrivate.id}`);
  await dismissConsent(page);
  const card = page.locator("#contact");
  await card.getByRole("button", { name: /show phone number/i }).click();
  await expect(card.locator("[data-contact-action='call']").first()).toBeVisible();
  const form = card.getByRole("form", { name: /message|enquir/i }).first();
  await form.getByLabel(/your name/i).fill(seeker.fullName);
  await form.getByLabel(/^email/i).fill(seeker.email);
  await form.getByLabel(/mobile|phone/i).first().fill(mobile);
  await form.getByRole("textbox", { name: /^message/i }).fill(`Call me on ${mobile} or write to ${seeker.email}`);
  await form.getByRole("button", { name: /send|contact the (owner|agent)/i }).first().click();
  // The reveal already made a lead, so the enquiry joins it ("Message added").
  await expect(card.getByText(/^(enquiry sent|message added)$/i).first()).toBeVisible();
  await dataLayer.waitFor("generate_lead");
  captured.push(...(await dataLayer.entries()));

  // A search whose text is a phone number.
  await page.goto("/search?city=bengaluru&q=9876543210");
  await page.locator("main").first().waitFor();
  const searches = await dataLayer.waitFor("search");
  captured.push(...(await dataLayer.entries()));

  const problems: string[] = [];
  for (const found of findPersonalData(JSON.stringify(captured))) problems.push(`dataLayer carries ${found.kind} "${found.value}"`);
  for (const event of (await dataLayer.events()).concat(searches)) {
    for (const key of ["search_term", "q"]) if (key in event.params) problems.push(`${event.name} carries ${key}`);
  }
  if (searches[0].params.has_search_term !== true) problems.push(`search has_search_term ${String(searches[0].params.has_search_term)} (want true)`);
  expect(problems).toEqual([]);
}));

test(...check("journey.analytics.filter-applied", "DEC-58, UAT-234 a search filter sends filter_applied with only filter_name and filter_value, and a search event with has_search_term", async ({ page, dataLayer }) => {
  await page.goto("/search?city=bengaluru&listingType=RENT");
  await dismissConsent(page);
  await page.locator("main a[href*='/properties/']").first().waitFor();
  const searches = await dataLayer.waitFor("search");
  const problems: string[] = [];
  if (searches[0].params.has_search_term !== false) problems.push(`search has_search_term ${String(searches[0].params.has_search_term)} (want false)`);
  const twoBhk = page.getByRole("button", { name: /^2 BHK\b/ }).filter({ visible: true }).first();
  await twoBhk.click();
  await expect(twoBhk).toHaveAttribute("aria-pressed", "true");
  const applied = await dataLayer.waitFor("filter_applied");
  const params = applied[applied.length - 1].params;
  if (JSON.stringify(Object.keys(params).sort()) !== JSON.stringify(["filter_name", "filter_value"])) {
    problems.push(`filter_applied params ${JSON.stringify(params)} (want only filter_name and filter_value)`);
  }
  if (params.filter_name !== "bedrooms" || params.filter_value !== "2") problems.push(`filter_applied ${JSON.stringify(params)} (want bedrooms = 2)`);
  for (const event of await dataLayer.events()) {
    for (const key of ["search_term", "q"]) if (key in event.params) problems.push(`${event.name} carries ${key}`);
  }
  expect(problems).toEqual([]);
}));
