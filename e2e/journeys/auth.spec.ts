import { ACCOUNTS } from "../fixtures/accounts";
import { runEmail } from "../fixtures/run";
import { check, expect, test } from "../fixtures/test";
import { createRunAccount, dismissConsent, emailField, registerAccountCleanup, signInWithEmail } from "../fixtures/ui";

/**
 * Account journeys (QA2-D `auth.spec.ts`): sign-in with `next=`, sign-up as a
 * seeker, owner and agent, duplicate email, protected routes, forgot and reset
 * password, sign out. Accounts a test creates are run-tagged and deleted by the
 * global teardown.
 */

/** Fills the sign-up form; the role button is picked by its visible label. */
async function fillRegister(page: import("@playwright/test").Page, data: { fullName: string; email: string; password: string; role?: RegExp }) {
  await dismissConsent(page);
  if (data.role) await page.getByRole("button", { name: data.role }).or(page.getByRole("radio", { name: data.role })).first().click();
  await page.getByLabel(/full name|your name/i).fill(data.fullName);
  await emailField(page).fill(data.email);
  await page.getByLabel(/^password$/i).fill(data.password);
  const consent = page.getByRole("checkbox", { name: /agree|terms|privacy/i });
  if (await consent.isVisible().catch(() => false)) await consent.check();
  await page.getByRole("button", { name: /create (an )?account|sign up|register/i }).click();
}

test(...check("journey.auth.sign-in-next", "UAT-020 wrong password shows a readable error; the right one lands on next=", async ({ page, api }) => {
  // A run account: wrong passwords count towards a sign-in lockout, which must never hit the shared demo accounts.
  const account = await createRunAccount(api, "SEEKER", "wrong-password");
  await page.goto("/login?next=/shortlist");
  await dismissConsent(page);
  await emailField(page).fill(account.email);
  await page.getByLabel(/^password$/i).fill("not-the-password-123");
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await expect(page.getByText(/(invalid|wrong|incorrect) (email or password|password)|email or password (is )?(wrong|incorrect)/i).first()).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
  await page.getByLabel(/^password$/i).fill(account.password);
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/shortlist");
}));

test(...check("journey.auth.register-seeker", "UAT-030 a new seeker signs up and lands on search, signed in", async ({ page }) => {
  const email = runEmail(`reg-seeker-${Date.now().toString(36)}`);
  const password = "e2e-seeker-password-1";
  registerAccountCleanup(email, password);
  await page.goto("/register");
  await fillRegister(page, { fullName: "E2E Seeker", email, password, role: /find a home|looking for a home|seeker/i });
  await expect(page).toHaveURL((url) => url.pathname === "/search");
  await expect(page.getByRole("link", { name: /^sign in$/i })).toHaveCount(0);
}));

test(...check("journey.auth.register-owner", "UAT-031 ?role=OWNER signs up an owner who lands on the dashboard with the Free plan", async ({ page, api }) => {
  const email = runEmail(`reg-owner-${Date.now().toString(36)}`);
  const password = "e2e-owner-password-1";
  registerAccountCleanup(email, password);
  await page.goto("/register?role=OWNER");
  await fillRegister(page, { fullName: "E2E Owner", email, password });
  await expect(page).toHaveURL((url) => url.pathname === "/dashboard");
  const me = await api.get<{ role: string }>("/auth/me", { bearer: await api.signIn(email, password) });
  expect(me.role).toBe("OWNER");
  await expect(page.getByText(/\bfree\b/i).first(), "the Free plan is shown").toBeVisible();
}));

test(...check("journey.auth.duplicate-email", "UAT-032 signing up with an existing email stays on the form with \"already exists\" and a sign-in link", async ({ page }) => {
  await page.goto("/register");
  await fillRegister(page, { fullName: "E2E Duplicate", email: ACCOUNTS.seeker.email!, password: "e2e-duplicate-pass-1" });
  await expect(page.getByText(/already (exists|registered|in use)|account with this email/i).first()).toBeVisible();
  await expect(page).toHaveURL(/\/register/);
  await expect(page.locator("main").getByRole("link", { name: /sign in/i }).first()).toBeVisible();
}));

test(...check("journey.auth.register-agent", "UAT-063 \"I'm an agent\" on /register creates an AGENT account", async ({ page, api }) => {
  const email = runEmail(`reg-agent-${Date.now().toString(36)}`);
  const password = "e2e-agent-password-1";
  registerAccountCleanup(email, password);
  await page.goto("/register");
  await fillRegister(page, { fullName: "E2E Agent", email, password, role: /agent|broker/i });
  await expect(page).not.toHaveURL(/\/register/);
  const me = await api.get<{ role: string }>("/auth/me", { bearer: await api.signIn(email, password) });
  expect(me.role).toBe("AGENT");
}));

test(...check("journey.auth.protected-routes", "UAT-072 signed out, private pages send you to /login?next=", async ({ page }) => {
  const problems: string[] = [];
  for (const path of ["/dashboard", "/dashboard/leads", "/dashboard/listings/new", "/shortlist", "/saved-searches", "/notifications"]) {
    await page.goto(path);
    try {
      await page.waitForURL((url) => url.pathname === "/login", { timeout: 10_000 });
      const next = new URL(page.url()).searchParams.get("next");
      if (next !== path) problems.push(`${path}: next=${next}`);
    } catch {
      problems.push(`${path}: stayed on ${new URL(page.url()).pathname}`);
    }
  }
  expect(problems).toEqual([]);
}));

test(...check("journey.auth.forgot-reset", "UAT-038 forgot password → reset link → the new password signs in, the old one does not", async ({ page, api, mock }) => {
  const account = await createRunAccount(api, "SEEKER", "reset");
  const since = new Date().toISOString();
  await page.goto("/login");
  await dismissConsent(page);
  await page.getByRole("link", { name: /forgot (your )?password/i }).click();
  await expect(page).toHaveURL(/\/forgot-password/);
  await emailField(page).fill(account.email);
  await page.getByRole("button", { name: /send|reset|continue/i }).first().click();
  await expect(page.getByText(/check your (email|inbox)|we('ve| have)? sent|if an account exists/i).first()).toBeVisible();

  const resets = await mock.recorded<{ token: string }>("password-reset", since);
  expect(resets.length, "a reset was issued").toBe(1);
  const newPassword = `${account.password}-new`;
  registerAccountCleanup(account.email, newPassword);
  await page.goto(`/reset-password?token=${encodeURIComponent(resets[0].token)}`);
  await page.getByLabel(/new password/i).first().fill(newPassword);
  const confirm = page.getByLabel(/confirm|repeat/i);
  if (await confirm.isVisible().catch(() => false)) await confirm.fill(newPassword);
  await page.getByRole("button", { name: /reset|save|set|update/i }).first().click();
  await expect(page.getByText(/password (has been |was )?(changed|reset|updated)|sign in with your new password/i).first()).toBeVisible();

  await signInWithEmail(page, account.email, newPassword);
  expect((await api.fetch("POST", "/auth/login", { data: { email: account.email, password: account.password } })).status(), "the old password").toBe(401);
}));

test(...check("journey.auth.sign-out", "UAT-027 sign out from the account menu: the header shows Sign in again", async ({ page }) => {
  const seeker = ACCOUNTS.seeker;
  await signInWithEmail(page, seeker.email!, seeker.password, "/search");
  const header = page.locator("header");
  const signOut = header.getByRole("button", { name: /sign out|log out/i }).or(header.getByRole("menuitem", { name: /sign out|log out/i }));
  if (!(await signOut.first().isVisible().catch(() => false))) {
    // Opened from the keyboard: a menu that opens on pointerdown can swallow a mouse click's pointerup.
    const menu = header.getByRole("button", { name: /account|menu|profile/i }).first();
    await menu.focus();
    await menu.press("Enter");
  }
  await page.getByRole("button", { name: /sign out|log out/i }).or(page.getByRole("menuitem", { name: /sign out|log out/i })).first().click();
  await expect(header.getByRole("link", { name: /^sign in$/i })).toBeVisible();
  const stored = await page.evaluate(() => Object.keys(localStorage).filter((k) => /token/i.test(k) && localStorage.getItem(k)));
  expect(stored, "no tokens left in storage").toEqual([]);
}));
