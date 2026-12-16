import { check, expect, test } from "../fixtures/test";
import { createRunAccount, signInWithEmail } from "../fixtures/ui";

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
