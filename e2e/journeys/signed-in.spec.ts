import { check, expect, test } from "../fixtures/test";
import { API_URL } from "../env";
import { runTitle } from "../fixtures/run";
import { chooseOption, createRunAccount, signInWithEmail } from "../fixtures/ui";

/**
 * Signed-in seeker journeys (QA2-D `signed-in.spec.ts`, P1 part). Each uses a
 * fresh run account so the shared demo accounts' shortlists and notifications
 * are never changed.
 */

test(...check("journey.signed-in.shortlist", "UAT-021 save a listing, find it on /shortlist, unsave removes it", async ({ page, api, mock }) => {
  const { named } = await mock.fixtures();
  const seeker = await createRunAccount(api, "SEEKER", "shortlister");
  const listing = await api.get<{ title: string }>(`/properties/${named.liveRentOwnerPrivate.id}`);
  await signInWithEmail(page, seeker.email, seeker.password, `/properties/${named.liveRentOwnerPrivate.id}`);
  const save = page.getByRole("button", { name: /^save$|save to shortlist|add to shortlist/i }).first();
  await save.click();
  await expect(page.getByRole("button", { name: /^saved$|remove from shortlist|saved to shortlist/i }).first()).toBeVisible();

  await page.goto("/shortlist");
  const item = page.locator("main").getByText(listing.title, { exact: false }).first();
  await expect(item).toBeVisible();
  await page.getByRole("button", { name: /remove from shortlist|unsave|remove/i }).first().click();
  await expect(page.locator("main").getByText(listing.title, { exact: false })).toHaveCount(0);
  const left = await api.get<unknown[]>("/shortlist", { bearer: seeker.token });
  expect(left, "the API shortlist is empty again").toEqual([]);
}));

test(...check("journey.signed-in.saved-search-alert", "UAT-023, UAT-024, UAT-025 save a search with instant alerts; a new match alerts in-app within 60 s; Mark all read clears it", async ({ page, api }) => {
  test.setTimeout(120_000);
  const seeker = await createRunAccount(api, "SEEKER", "alerts");
  await signInWithEmail(page, seeker.email, seeker.password, "/search?city=hyderabad&listingType=RENT&bedrooms=3");
  await page.locator("main a[href*='/properties/']").first().waitFor();
  await page.getByRole("button", { name: /save (this )?search|create alert|get alerts/i }).first().click();
  const dialog = page.getByRole("dialog");
  const name = dialog.getByRole("textbox", { name: /name/i });
  await expect(name, "the name is prefilled from the criteria").not.toHaveValue("");
  const savedName = await name.inputValue();
  await chooseOption(page, /^(alert me|alerts|how often|frequency)/i, /as soon as something matches|instant/i, dialog);
  await dialog.getByRole("button", { name: /^save/i }).click();
  await expect(dialog).toBeHidden();

  await page.goto("/saved-searches");
  const row = page.locator("main").getByText(savedName, { exact: false }).first();
  await expect(row).toBeVisible();
  await expect(page.locator("main").getByText(/instant/i).first(), "listed with instant alerts").toBeVisible();

  // A run owner posts a matching home (post-moderation: live at once).
  const owner = await createRunAccount(api, "OWNER", "alert-poster");
  const title = runTitle("3 BHK flat for the alert journey");
  await api.post("/properties", {
    title, description: "Three bedrooms with covered parking; posted by the e2e alert journey.",
    listingType: "RENT", propertyType: "APARTMENT", price: 45000, bedrooms: 3, bathrooms: 3, carpetAreaSqft: 1350,
    city: "Hyderabad", localitySlug: "hyderabad-kondapur", state: "Telangana", latitude: 17.469, longitude: 78.357,
    images: [{ url: `${API_URL}/__img/b1r2k0a1/1.jpg` }],
  }, { bearer: owner.token });

  await expect.poll(async () => {
    await page.goto("/notifications");
    // The inbox may render after hydration: give each look a few seconds.
    return page.locator("main").getByText(title, { exact: false }).first().waitFor({ timeout: 5_000 }).then(() => true, () => false);
  }, { message: "an in-app alert for the new match", timeout: 60_000, intervals: [1_000] }).toBe(true);
  const link = page.locator("main a[href*='/search?']").filter({ hasText: title }).first();
  await expect(link, "the alert links to the results").toHaveAttribute("href", /city=hyderabad/);

  await page.getByRole("button", { name: /mark all (as )?read/i }).click();
  await expect.poll(async () => (await api.get<{ count: number }>("/notifications/unread-count", { bearer: seeker.token })).count).toBe(0);
}));
