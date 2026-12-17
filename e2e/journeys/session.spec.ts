import type { Page } from "@playwright/test";

import { API_URL } from "../env";
import { ACCOUNTS } from "../fixtures/accounts";
import { runTitle } from "../fixtures/run";
import { check, expect, test } from "../fixtures/test";
import { createRunAccount, signInWithEmail } from "../fixtures/ui";

/**
 * Session and account-area journeys (QA2-D `session.spec.ts`, `agent.spec.ts`
 * part): a dead session, a silent refresh, the agent's seller tools and "My
 * enquiries". The session checks plant tokens where the website keeps them
 * today (`nivas.accessToken` / `nivas.refreshToken` in localStorage); if
 * round 2 moves them, these two checks change with it.
 */

/** Puts tokens in storage before the website's first script runs, once per tab (later loads keep what the site stored). */
async function plantTokens(page: Page, access: string, refresh: string): Promise<void> {
  await page.addInitScript(([a, r]) => {
    if (sessionStorage.getItem("e2e.planted")) return;
    sessionStorage.setItem("e2e.planted", "1");
    localStorage.setItem("nivas.accessToken", a);
    localStorage.setItem("nivas.refreshToken", r);
  }, [access, refresh]);
}

test(...check("journey.session.dead", "UAT-070 a dead session on /dashboard: at most one \"session expired\" message, then /login?next=/dashboard", async ({ page }) => {
  await plantTokens(page, "mock-access.not-a-user", "mock-refresh.not-a-user");
  await page.goto("/dashboard");
  await page.waitForURL((url) => url.pathname === "/login", { timeout: 15_000 });
  expect(new URL(page.url()).searchParams.get("next")).toBe("/dashboard");
  await page.waitForTimeout(1_000);
  const messages = await page.getByText(/session (has )?expired/i).count();
  expect(messages, "\"session expired\" messages").toBeLessThanOrEqual(1);
}));

test(...check("journey.session.silent-refresh", "UAT-071 an expired access token with a valid refresh token renews silently and stays on the protected page", async ({ page, api }) => {
  const seeker = await createRunAccount(api, "SEEKER", "refresh");
  const tokens = await api.post<{ refreshToken: string }>("/auth/login", { email: seeker.email, password: seeker.password });
  await plantTokens(page, "mock-access.expired-token", tokens.refreshToken);
  // /saved-searches, not /shortlist: today's /shortlist also reads the pre-§3 /me/enquiries page and can crash
  // on the contract mock (journey.signed-in.shortlist), which has nothing to do with the refresh.
  await page.goto("/saved-searches");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/saved searches/i);
  await page.waitForTimeout(1_500);
  expect(new URL(page.url()).pathname, "still on /saved-searches").toBe("/saved-searches");
  await expect(page.getByText(/session (has )?expired/i)).toHaveCount(0);
}));

test(...check("journey.agent.dashboard", "UAT-060, UAT-062 an agent has the seller tools: listings, New listing, and the leads page with its stats", async ({ page }) => {
  const agent = ACCOUNTS.agent;
  await signInWithEmail(page, agent.email!, agent.password, "/dashboard");
  await expect(page.locator("main").getByRole("link", { name: /new listing|post (a )?property/i }).first()).toBeVisible();
  await expect(page.locator("main a[href*='/dashboard/listings/']").first()).toBeVisible();
  await page.goto("/dashboard/leads");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText(/this page couldn.t load|something went wrong/i)).toHaveCount(0);
}));

test(...check("journey.signed-in.my-enquiries", "UAT-026, UAT-195 \"My enquiries\" lists the listing, the date and the message of each enquiry sent", async ({ page, api }) => {
  const owner = await createRunAccount(api, "OWNER", "enquired");
  const title = runTitle("2 BHK flat for the enquiries journey");
  const listing = await api.post<{ id: string }>("/properties", {
    title, description: "Two bedrooms and a balcony; posted by the e2e enquiries journey.",
    listingType: "RENT", propertyType: "APARTMENT", price: 30000, bedrooms: 2, bathrooms: 2, carpetAreaSqft: 900,
    city: "Hyderabad", localitySlug: "hyderabad-kondapur", state: "Telangana", latitude: 17.469, longitude: 78.357,
    images: [{ url: `${API_URL}/__img/b1r2k0a1/1.jpg` }],
  }, { bearer: owner.token });
  const seeker = await createRunAccount(api, "SEEKER", "enquirer");
  const message = `${runTitle("enquiry")}: can I visit on Saturday?`;
  await api.post(`/properties/${listing.id}/leads`, {
    name: "E2E Enquirer", email: seeker.email, phone: `97${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`, message,
  }, { bearer: seeker.token, headers: { "Idempotency-Key": `${listing.id}-${Date.now()}` } });

  await signInWithEmail(page, seeker.email, seeker.password, "/enquiries");
  await expect(page).toHaveURL(/\/enquiries/);
  const main = page.locator("main");
  // The row links to the home; its name is the redacted title or the generated headline (W2-GATE-3/5), so the
  // check reads the link, not the seller's words.
  const { ref } = await api.get<{ ref: string }>(`/properties/${listing.id}`);
  await expect(main.locator(`a[href*='${ref}']`).filter({ hasText: /\S/ }).first()).toBeVisible();
  await expect(main.getByText(message, { exact: false }).first()).toBeVisible();
  await expect(main.getByText(/today|just now|\d{1,2} (dec|december)|\d{4}-\d{2}-\d{2}/i).first(), "the date").toBeVisible();
}));
