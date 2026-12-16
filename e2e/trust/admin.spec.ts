import { BASE_URL } from "../env";
import { ACCOUNTS } from "../fixtures/accounts";
import { createRunListing } from "../fixtures/hostile";
import { check, expect, test } from "../fixtures/test";
import { chooseOption, createRunAccount, dismissConsent, signInWithEmail } from "../fixtures/ui";

/**
 * The admin console (QA2-K, F-25, FE2-11): who may use it, and a takedown and
 * a restore driven through it. The seeker and admin demo accounts are only
 * signed in with; every listing acted on is one the run published.
 */

const GRANT_CONSENT = `try { localStorage.setItem("nivas.analytics.consent", "granted"); } catch (e) {}`;

test(...check("trust.admin.access", "UAT-214 every admin API answers 401 signed out and 403 to a seeker; /admin sends a seeker home and a visitor to sign-in; it is noindex, disallowed in robots.txt and sends nothing to GA", async ({ page, api, mock, request, dataLayer }) => {
  const { named } = await mock.fixtures();
  const listingId = named.liveRentOwnerPrivate.id;
  const seekerId = (await api.get<{ id: string }>("/auth/me", { as: "seeker" })).id;
  const calls: Array<[string, string, unknown?]> = [
    ["GET", "/admin/moderation/queue?type=REPORTS"],
    ["GET", "/admin/listing-reports?status=OPEN"],
    ["GET", `/admin/moderation/audit?listingId=${listingId}`],
    ["POST", `/admin/listings/${listingId}/acknowledge`],
    ["POST", `/admin/listings/${listingId}/takedown`, { reasonCode: "FRAUD", note: "e2e access check, must be refused" }],
    ["POST", `/admin/listings/${listingId}/restore`],
    ["POST", `/admin/listings/${listingId}/reports/dismiss`, { note: "e2e access check" }],
    ["POST", `/admin/users/${seekerId}/deactivate`],
    ["POST", `/admin/users/${seekerId}/seller-type`, { sellerType: "AGENT", reason: "e2e access check" }],
  ];
  const problems: string[] = [];
  for (const [method, path, data] of calls) {
    const anonymous = await api.fetch(method, path, { data });
    if (anonymous.status() !== 401) problems.push(`${method} ${path} signed out: ${anonymous.status()}, expected 401`);
    const seeker = await api.fetch(method, path, { as: "seeker", data });
    if (seeker.status() !== 403) problems.push(`${method} ${path} as seeker: ${seeker.status()}, expected 403`);
  }
  const queue = await api.fetch("GET", "/admin/moderation/queue?type=REPORTS", { as: "admin" });
  if (queue.status() !== 200) problems.push(`GET /admin/moderation/queue as admin: ${queue.status()}, expected 200`);

  const robots = await (await request.get(`${BASE_URL}/robots.txt`)).text();
  if (!/^Disallow:\s*\/admin\b/m.test(robots)) problems.push("robots.txt does not disallow /admin");
  expect(problems).toEqual([]);

  await page.goto("/admin");
  await expect(page, "a signed-out visitor goes to sign-in").toHaveURL(/\/login\?next=%2Fadmin/);
  const seeker = ACCOUNTS.seeker;
  await signInWithEmail(page, seeker.email!, seeker.password, "/admin");
  await expect(page, "a seeker goes home").toHaveURL((url) => url.pathname === "/");

  await page.context().clearCookies();
  await page.evaluate(() => localStorage.clear());
  await page.addInitScript({ content: GRANT_CONSENT });
  const admin = ACCOUNTS.admin;
  await signInWithEmail(page, admin.email!, admin.password, "/admin");
  // A fresh load of /admin, so every GA request and dataLayer entry below is the console's own.
  const gaRequests: string[] = [];
  page.on("request", (r) => {
    if (/googletagmanager\.com|google-analytics\.com/.test(r.url())) gaRequests.push(r.url());
  });
  await page.goto("/admin");
  await expect(page.getByRole("heading", { level: 1, name: "Moderation" })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await page.waitForTimeout(1500);
  expect(await dataLayer.events(), "no GA event from the admin console").toEqual([]);
  expect(gaRequests, "the admin console does not load GA").toEqual([]);
}));

test(...check("trust.admin.takedown", "UAT-215 an admin takes a reported listing down for fraud: its URL answers 410 within 60 s, the audit log says who, when, what and why, and the report is actioned", async ({ page, api, request }, testInfo) => {
  testInfo.setTimeout(150_000);
  const owner = await createRunAccount(api, "OWNER", "taken-down");
  const listing = await createRunListing(api, owner.token, "flat to take down");
  const reporter = await createRunAccount(api, "SEEKER", "takedown-reporter");
  await api.post(`/properties/${listing.id}/reports`, { reason: "FRAUD_ADVANCE_PAYMENT" }, { bearer: reporter.token });
  const url = `${BASE_URL}${listing.path}`;
  expect((await request.get(url, { maxRedirects: 0 })).status(), "live before the takedown").toBe(200);

  const admin = ACCOUNTS.admin;
  await signInWithEmail(page, admin.email!, admin.password, `/admin/listings/${listing.id}`);
  await dismissConsent(page);
  await page.getByRole("button", { name: "Take down" }).click();
  const dialog = page.getByRole("dialog");
  await chooseOption(page, /^reason$/i, /fraud or scam/i, dialog);
  const note = "Asked seekers for a deposit before any visit.";
  await dialog.getByLabel("Note to the seller").fill(note);
  await dialog.getByRole("button", { name: "Take down" }).click();
  await expect(page.getByText("Listing taken down")).toBeVisible();

  const log = page.getByRole("listitem").filter({ hasText: "Taken down" }).first();
  await expect(log).toBeVisible();
  await expect(log).toContainText("Reason: Fraud or scam");
  await expect(log).toContainText(note);
  await expect(log).toContainText(/By admin [0-9a-z]+/i);

  const audit = await api.get<Array<{ at: string; adminId: string; action: string; reasonCode: string | null; note: string | null }>>(
    "/admin/moderation/audit", { as: "admin", params: { listingId: listing.id } });
  const adminId = (await api.get<{ id: string }>("/auth/me", { as: "admin" })).id;
  expect(audit.find((a) => a.action === "TAKEDOWN"), "an audit row with who, when, what and why").toMatchObject({ adminId, reasonCode: "FRAUD", note });
  const reports = await api.get<{ content: Array<{ ref: string; status: string }> }>("/admin/listing-reports", { as: "admin" });
  expect(reports.content.filter((r) => r.ref === listing.ref).map((r) => r.status), "the report is actioned").toEqual(["ACTIONED"]);

  // The proxy keeps a LIVE answer for 60 s (§1.5).
  await expect.poll(async () => (await request.get(url, { maxRedirects: 0 })).status(), {
    message: `${listing.path} after the takedown`, timeout: 75_000, intervals: [5_000],
  }).toBe(410);
}));

test(...check("trust.admin.restore", "UAT-215 an admin restores a taken-down listing from its audit page and its URL answers 200 again", async ({ page, api, request }) => {
  const owner = await createRunAccount(api, "OWNER", "restored");
  const listing = await createRunListing(api, owner.token, "flat to restore");
  // Taken down through the API (trust.admin.takedown checks the 410). Its public URL is not opened while it is
  // down: the proxy keeps a GONE answer for 300 s (§1.5), by ref and by id.
  await api.post(`/admin/listings/${listing.id}/takedown`, { reasonCode: "MISLEADING", note: "e2e: taken down to be restored" }, { as: "admin" });

  const admin = ACCOUNTS.admin;
  await signInWithEmail(page, admin.email!, admin.password, `/admin/listings/${listing.id}`);
  await dismissConsent(page);
  await expect(page.getByText(/not on the public site/i)).toBeVisible();
  await page.getByRole("button", { name: "Restore" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Restore" }).click();
  await expect(page.getByText("Listing restored")).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Restored" }).first()).toBeVisible();

  const res = await request.get(`${BASE_URL}${listing.path}`, { maxRedirects: 0 });
  expect(res.status(), `${listing.path} after the restore`).toBe(200);
}));
