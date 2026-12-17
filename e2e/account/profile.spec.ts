import { BASE_URL, BLOCKED_HOSTS } from "../env";
import type { Api } from "../fixtures/api";
import { check, expect, test } from "../fixtures/test";
import { createRunAccount, dismissConsent, signInWithEmail } from "../fixtures/ui";

/**
 * Profile, phone change and session security (QA2-K, F-31, FE2-20): every
 * account here is one the run created; "Sign out of all devices" is only ever
 * used on such an account (it revokes the account's sessions on the mock too).
 */

const MOCK_OTP = "123456";

function runMobile(): string {
  return `97${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
}

interface Me { fullName: string; phone: string | null; phoneVerified: boolean; sellerType: string | null; agencyName: string | null; agentReraNumber: string | null; agentReraState: string | null }

async function me(api: Api, token: string): Promise<Me> {
  return api.get<Me>("/auth/me", { bearer: token });
}

test(...check("account.profile.name-and-agent", "UAT-225 a seller changes their name and switches to Agent with the agency and RERA fields; both are saved, and the page is noindex,nofollow", async ({ page, api, dataLayer }) => {
  const user = await createRunAccount(api, "OWNER", "profile");
  await signInWithEmail(page, user.email, user.password, "/account");
  await dismissConsent(page);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex,\s*nofollow/);

  const name = page.getByLabel("Name", { exact: true });
  await name.fill("E2E Renamed Seller");
  await page.getByRole("radio", { name: /^an agent/i }).check();
  await page.getByLabel("Agency name").fill("E2E Homes and Realty");
  await page.getByLabel("RERA agent registration number").fill("A51900012345");
  await page.getByLabel("RERA state").fill("mh");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Profile saved")).toBeVisible();

  expect(await me(api, user.token)).toMatchObject({
    fullName: "E2E Renamed Seller",
    sellerType: "AGENT",
    agencyName: "E2E Homes and Realty",
    agentReraNumber: "A51900012345",
    agentReraState: "MH",
  });
  const [event] = await dataLayer.waitFor("profile_updated");
  expect(event.params).toMatchObject({ section: "profile" });

  await page.reload();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("E2E Renamed Seller");
  await expect(page.getByRole("radio", { name: /^an agent/i })).toBeChecked();
}));

test(...check("account.profile.phone-change", "UAT-225 the mobile number changes only after the code sent to the new number is entered", async ({ page, api }) => {
  const user = await createRunAccount(api, "SEEKER", "phone-change");
  const first = runMobile();
  await api.post("/auth/me/phone/request", { phone: first }, { bearer: user.token });
  await api.post("/auth/me/phone/verify", { phone: first, code: MOCK_OTP }, { bearer: user.token });
  await signInWithEmail(page, user.email, user.password, "/account");
  await dismissConsent(page);

  const next = runMobile();
  await page.getByRole("button", { name: "Change number" }).click();
  await page.getByLabel("Your mobile number").fill(next);
  await page.getByRole("button", { name: "Send code" }).click();
  const code = page.getByLabel("Code sent by SMS");
  await expect(code).toBeVisible();
  expect((await me(api, user.token)).phone, "unchanged until the code is entered").toBe(`+91${first}`);

  await code.fill(MOCK_OTP);
  await page.getByRole("button", { name: "Verify and save number" }).click();
  await expect(page.getByText("Number saved")).toBeVisible();
  expect(await me(api, user.token)).toMatchObject({ phone: `+91${next}`, phoneVerified: true });
}));

test(...check("account.profile.sign-out-everywhere", "UAT-225 \"Sign out of all devices\" signs this browser out and a second browser at its next refresh", async ({ page, api, browser }) => {
  const user = await createRunAccount(api, "SEEKER", "everywhere");
  const other = await browser.newContext({ baseURL: BASE_URL });
  // Like every test context (fixtures/test.ts): no test traffic reaches analytics.
  for (const host of BLOCKED_HOSTS) await other.route(`https://${host}/**`, (route) => route.abort("blockedbyclient"));
  try {
    const second = await other.newPage();
    await signInWithEmail(second, user.email, user.password, "/account");
    await expect(second.getByRole("heading", { level: 1, name: "Account" })).toBeVisible();

    await signInWithEmail(page, user.email, user.password, "/account");
    await dismissConsent(page);
    await page.getByRole("button", { name: "Sign out of all devices" }).click();
    await expect(page.getByText("Signed out on every device")).toBeVisible();
    await expect(page.getByRole("link", { name: /^sign in$/i }).first()).toBeVisible();

    // The API revokes refresh tokens only; the second browser's access token is a stateless JWT that works
    // until it expires (15 minutes). Stand in for that expiry: a token with anything appended is rejected
    // like an expired one (401) by the API and by the mock, so the next request must refresh, and the
    // revoked refresh token must send this browser to sign in.
    const expired = await second.evaluate(() => {
      const key = "nivas.accessToken";
      const token = localStorage.getItem(key);
      if (token) localStorage.setItem(key, `${token}~expired`);
      return Boolean(token);
    });
    expect(expired, "the second browser held an access token").toBe(true);
    const refreshed = second.waitForResponse((r) => /\/api\/v1\/auth\/refresh$/.test(new URL(r.url()).pathname), { timeout: 15_000 });
    await second.reload();
    expect((await refreshed).status(), "the second browser's refresh is refused (revoked)").toBe(401);
    await expect(second, "the second browser is sent to sign in").toHaveURL(/\/login/);
    const stored = await second.evaluate(() => Object.keys(localStorage).filter((k) => /token/i.test(k) && localStorage.getItem(k)));
    expect(stored, "no session tokens left in the second browser").toEqual([]);
  } finally {
    await other.close();
  }
}));
