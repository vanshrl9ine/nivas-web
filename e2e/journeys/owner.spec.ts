import path from "node:path";

import type { Page } from "@playwright/test";

import { API_URL, BASE_URL } from "../env";
import { runTitle } from "../fixtures/run";
import { check, expect, test } from "../fixtures/test";
import { chooseOption, createRunAccount, dismissConsent, organicListingLinks, refOf, signInWithEmail } from "../fixtures/ui";

/**
 * Owner journey (QA2-D `owner.spec.ts`, UAT-040, UAT-042, UAT-053, UAT-117):
 * a new owner posts a listing through the form, it appears in search, an edit
 * keeps its ref and photos, closing it takes it out of search and its public
 * URL answers 410. The owner is a run account (deleted by the teardown, which
 * also closes anything it still has live). Listings go to Hyderabad, where no
 * demo account has an instant saved search, so no demo inbox gets an alert.
 */

interface OwnerListing {
  id: string;
  ref?: string;
  slug?: string;
  title: string;
  status: string;
  description?: string | null;
  images?: unknown[];
}

const PHOTO = path.join(__dirname, "..", "mock-api", "assets");

async function fillIfVisible(page: Page, label: RegExp, value: string): Promise<void> {
  const field = page.getByLabel(label).first();
  if (await field.isVisible().catch(() => false)) await field.fill(value);
}

/** Photos: the uploader (FE2-12) when there is a file input, else today's URL fields with the API's own images. */
async function addPhotos(page: Page): Promise<void> {
  const files = page.locator("input[type=file]");
  if (await files.count()) {
    const fs = await import("node:fs");
    // The form asks for at least 3 photos (FE2-12: "Add at least 3 photos").
    const jpgs = fs.readdirSync(PHOTO).filter((f) => f.endsWith(".jpg") && !f.startsWith("og")).slice(0, 3);
    await files.first().setInputFiles(jpgs.map((f) => path.join(PHOTO, f)));
    // Each row says "Uploading N%" / "Processing…" until "Ready" (FE2-12); wait for every row to be ready.
    await expect(page.getByText(/^ready$/i)).toHaveCount(jpgs.length, { timeout: 30_000 });
    await expect(page.getByText(/processing|uploading/i)).toHaveCount(0, { timeout: 30_000 });
    return;
  }
  const urls = page.getByRole("textbox", { name: /photo \d+ url/i });
  const count = await urls.count();
  for (let i = 0; i < count; i += 1) await urls.nth(i).fill(`${API_URL}/__img/b1r2k0a1/${(i % 3) + 1}.jpg`);
}

async function mine(api: import("../fixtures/api").Api, token: string): Promise<OwnerListing[]> {
  const body = await api.get<{ content: OwnerListing[] }>("/properties/mine", { bearer: token, params: { size: 100 } });
  return body.content;
}

test(...check("journey.owner.post-edit-close", "UAT-040, UAT-042, UAT-053 post → in search → edit keeps ref and photos → close → out of search", async ({ page, api }) => {
  test.setTimeout(120_000);
  const owner = await createRunAccount(api, "OWNER", "poster");
  const title = runTitle("2 BHK flat near Durgam Cheruvu");
  await signInWithEmail(page, owner.email, owner.password, "/dashboard/listings/new");
  await dismissConsent(page);

  await page.getByLabel(/^title$/i).fill(title);
  await chooseOption(page, /listing type|rent or sell|i want to/i, /rent/i);
  await chooseOption(page, /property type/i, /apartment|flat/i);
  await page.getByLabel(/^description$/i).fill(`${title}. Two bedrooms, two bathrooms, covered parking and a balcony facing the park.`);
  await page.getByLabel(/monthly rent|^price|rent \(₹\)/i).first().fill("41000");
  await fillIfVisible(page, /^bedrooms$/i, "2");
  await fillIfVisible(page, /^bathrooms$/i, "2");
  await fillIfVisible(page, /carpet area/i, "900");
  await chooseOption(page, /^city$/i, /hyderabad/i);
  await chooseOption(page, /^locality$/i, /madhapur/i);
  await fillIfVisible(page, /^state$/i, "Telangana");
  await fillIfVisible(page, /^pincode$/i, "500081");
  await fillIfVisible(page, /^latitude$/i, "17.448");
  await fillIfVisible(page, /^longitude$/i, "78.391");
  await addPhotos(page);
  await page.getByRole("button", { name: /^(save and publish|publish)/i }).click();
  // "Published" (a toast that may already be gone) or the listing in the seller's list; the API says ACTIVE.
  await expect(
    page.getByText(/published/i).or(page.locator("main").getByRole("link", { name: title })).first(),
  ).toBeVisible({ timeout: 15_000 });

  const posted = (await mine(api, owner.token)).find((l) => l.title === title);
  expect(posted, "the listing is in /properties/mine").toBeTruthy();
  expect(posted!.status).toBe("ACTIVE");
  expect(posted!.ref, "the listing has a ref").toBeTruthy();

  // Searchable within 30 s (UAT-040).
  await expect.poll(async () => {
    await page.goto("/search?city=hyderabad&listingType=RENT&sort=NEWEST");
    await page.locator("main a[href*='/properties/']").first().waitFor({ timeout: 10_000 }).catch(() => undefined);
    return (await organicListingLinks(page)).some((c) => refOf(c.href) === posted!.ref);
  }, { message: "the new listing is in search", timeout: 30_000, intervals: [2_000] }).toBe(true);

  // Edit: the description changes, the ref, slug and photos do not (UAT-042).
  const before = await api.get<OwnerListing>(`/properties/${posted!.id}/manage`, { bearer: owner.token });
  await page.goto(`/dashboard/listings/${posted!.id}`);
  const description = page.getByLabel(/^description$/i);
  await description.fill(`${title}. Repainted this month; two bedrooms, two bathrooms and covered parking.`);
  await page.getByRole("button", { name: /save changes/i }).click();
  await expect(page.getByText(/saved/i).or(page.locator("main").getByRole("link", { name: title })).first()).toBeVisible();
  const manage = () => api.get<OwnerListing>(`/properties/${posted!.id}/manage`, { bearer: owner.token });
  await expect.poll(async () => (await manage()).description ?? "", { message: "the new description is saved" }).toContain("Repainted");
  const edited = await manage();
  const problems: string[] = [];
  if (edited.ref !== posted!.ref) problems.push(`ref changed ${posted!.ref} → ${edited.ref}`);
  if (edited.slug !== posted!.slug) problems.push(`slug changed ${posted!.slug} → ${edited.slug}`);
  if (edited.status !== "ACTIVE") problems.push(`status ${edited.status} after the edit`);
  if ((edited.images?.length ?? 0) !== (before.images?.length ?? 0) || !before.images?.length) {
    problems.push(`photos ${before.images?.length} → ${edited.images?.length}`);
  }
  expect(problems).toEqual([]);

  // Close as rented out (UAT-053), from the listing's own page.
  await page.goto(`/dashboard/listings/${posted!.id}`);
  await page.getByRole("button", { name: /close listing/i }).first().click();
  await chooseOption(page, /reason|why|what happened/i, /rented/i).catch(async () => {
    await page.getByRole("radio", { name: /rented/i }).first().check();
  });
  await page.getByRole("dialog").getByRole("button", { name: /close listing|confirm|close it/i }).first().click();
  await expect.poll(async () => (await mine(api, owner.token)).find((l) => l.id === posted!.id)?.status).toBe("RENTED");
  await expect.poll(async () => {
    await page.goto("/search?city=hyderabad&listingType=RENT&sort=NEWEST");
    await page.locator("main a[href*='/properties/']").first().waitFor({ timeout: 10_000 }).catch(() => undefined);
    return (await organicListingLinks(page)).some((c) => refOf(c.href) === posted!.ref);
  }, { message: "the closed listing left search", timeout: 30_000, intervals: [2_000] }).toBe(false);
}));

test(...check("journey.owner.closed-is-gone", "UAT-117 a listing its owner closed answers 410 at its public URL, with a way on to similar homes", async ({ api, request }) => {
  const owner = await createRunAccount(api, "OWNER", "closer");
  const created = await api.post<OwnerListing>("/properties", {
    title: runTitle("2 BHK flat to be closed"),
    description: "Two bedrooms, two bathrooms and a balcony; closed by the e2e run.",
    listingType: "RENT",
    propertyType: "APARTMENT",
    price: 39000,
    bedrooms: 2,
    bathrooms: 2,
    carpetAreaSqft: 900,
    city: "Hyderabad",
    localitySlug: "hyderabad-madhapur",
    state: "Telangana",
    latitude: 17.448,
    longitude: 78.391,
    images: [{ url: `${API_URL}/__img/b1r2k0a1/1.jpg` }],
  }, { bearer: owner.token });
  await api.json("PATCH", `/properties/${created.id}/status`, { bearer: owner.token, data: { status: "ACTIVE" } });
  const live = (await mine(api, owner.token)).find((l) => l.id === created.id)!;
  await api.json("PATCH", `/properties/${created.id}/status`, { bearer: owner.token, data: { status: "RENTED", reason: "RENTED_ON_NIVAS" } });

  const publicPath = `/properties/${live.slug}-${live.ref}`;
  const res = await request.get(`${BASE_URL}${publicPath}`, { maxRedirects: 0 });
  expect(res.status(), `GET ${publicPath}`).toBe(410);
  const html = await res.text();
  expect(html, "the 410 page says the home is no longer available").toMatch(/no longer available|rented out|has been rented/i);
  expect(html, "the 410 page links to the city's homes").toMatch(/href="\/(city\/hyderabad|rent\/[^"]*hyderabad)/);
}));
