import { check, expect, test } from "../fixtures/test";
import { createRunListing, leaksIn, markerDigits, markerMailbox } from "../fixtures/hostile";
import { createRunAccount, dismissConsent, signInWithEmail } from "../fixtures/ui";

/**
 * W2-GATE-4 and W2-GATE-5 at runtime: the pages that fetch listings in the browser (/compare, Recently viewed
 * on the home page, /shortlist) show the generated headline, never the seller's title. A run seller's listing
 * gets a title with a phone number and an email (the mock's `PATCH /__listings`, as a backend without BE1-18
 * keeps it), and the rendered DOM, attributes included, must hold neither.
 */

/** The generated headline the tiles show instead ("2 BHK Apartment for Rent in Kondapur, Hyderabad"). */
const HEADLINE = /\d BHK .* for (Rent|Sale) in /i;

async function hostileListing(api: import("../fixtures/api").Api, mock: import("../fixtures/api").MockControl, label: string) {
  const owner = await createRunAccount(api, "OWNER", label);
  const listing = await createRunListing(api, owner.token, label);
  const phone = markerDigits();
  const mailbox = markerMailbox();
  await mock.patchListing(listing.ref, { title: `2BHK call ${phone.slice(0, 5)} ${phone.slice(5)} or ${mailbox}@gmail.com` });
  return { listing, markers: [{ label: "title phone", marker: phone }, { label: "title email", marker: mailbox }] };
}

test(...check("journey.privacy.compare-headline", "W2-GATE-4 /compare names each home by its generated headline, never the seller's title, in headers and short names", async ({ page, api, mock }) => {
  const { named } = await mock.fixtures();
  const { listing, markers } = await hostileListing(api, mock, "compare-title");
  await page.goto(`/compare?ids=${listing.ref},${named.liveRentOwnerPrivate.ref}`);
  await dismissConsent(page);
  // Both columns are headed by a generated headline (a narrow layout may keep a hidden copy, so count visible ones).
  await expect.poll(() => page.getByText(HEADLINE).filter({ visible: true }).count(), { message: "a headline per column" }).toBeGreaterThanOrEqual(2);
  const dom = await page.evaluate(() => document.documentElement.outerHTML);
  expect(leaksIn(dom, markers), "the seller's title on /compare").toEqual([]);
}));

test(...check("journey.privacy.recently-viewed-headline", "W2-GATE-5 Recently viewed on the home page and the /shortlist tiles show the generated headline, never the seller's title", async ({ page, api, mock }) => {
  const { listing, markers } = await hostileListing(api, mock, "tile-title");
  const seeker = await createRunAccount(api, "SEEKER", "tile-title");
  await api.json("PUT", `/shortlist/${listing.ref}`, { bearer: seeker.token, data: {} });
  // Opening the listing signed in records the view the home page's Recently viewed lists.
  await signInWithEmail(page, seeker.email, seeker.password, listing.path);
  await dismissConsent(page);
  await page.getByRole("heading", { level: 1 }).first().waitFor();
  await expect.poll(async () => (await api.get<unknown[]>("/me/recently-viewed", { bearer: seeker.token })).length,
    { message: "the listing view is recorded" }).toBeGreaterThan(0);

  const problems: string[] = [];
  await page.goto("/");
  const recent = page.locator("section[aria-labelledby='recently-viewed']");
  await expect(recent.getByText(HEADLINE).filter({ visible: true }).first()).toBeVisible({ timeout: 15_000 });
  for (const leak of leaksIn(await recent.evaluate((el) => el.outerHTML), markers)) problems.push(`/ Recently viewed: ${leak}`);
  for (const leak of leaksIn(await page.evaluate(() => document.documentElement.outerHTML), markers)) problems.push(`/: ${leak}`);

  await page.goto("/shortlist");
  await expect(page.getByText(HEADLINE).filter({ visible: true }).first()).toBeVisible({ timeout: 15_000 });
  for (const leak of leaksIn(await page.evaluate(() => document.documentElement.outerHTML), markers)) problems.push(`/shortlist: ${leak}`);
  expect(problems).toEqual([]);
}));
