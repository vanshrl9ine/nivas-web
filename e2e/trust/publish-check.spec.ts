import { createRunListing } from "../fixtures/hostile";
import { check, expect, test } from "../fixtures/test";
import { createRunAccount, dismissConsent, signInWithEmail } from "../fixtures/ui";

/**
 * Contact details blocked at publish, web side (QA2-K, F-26, UAT-217): an
 * owner who adds a phone number or an email to a live listing's description
 * sees the rule under the field, the live listing keeps its old text, and
 * `publish_check_blocked` names the check. Which spellings the API catches is
 * qa1's API check; the two here are ones every implementation refuses.
 */

const MESSAGE = "Contact details can't go in the description. Seekers reach you through Nivas.";

test(...check("trust.publish-check.contact-in-description", "UAT-217 web: editing a live listing to add \"+91-98765-43210\" or an email is refused with the rule under Description; the live text is unchanged and publish_check_blocked names the check", async ({ page, api, dataLayer }) => {
  const owner = await createRunAccount(api, "OWNER", "publish-check");
  const listing = await createRunListing(api, owner.token, "publish check");
  const manage = () => api.get<{ description: string; status: string }>(`/properties/${listing.id}/manage`, { bearer: owner.token });
  const before = await manage();

  await signInWithEmail(page, owner.email, owner.password, `/dashboard/listings/${listing.id}`);
  await dismissConsent(page);
  const problems: string[] = [];
  for (const contact of ["Call +91-98765-43210 for a visit.", "Write to e2e.owner.contact@example.com for a visit."]) {
    const description = page.getByLabel(/^description$/i);
    await description.fill(`Two bedrooms and two bathrooms near the metro. ${contact}`);
    const [saved] = await Promise.all([
      page.waitForResponse((r) => r.request().method() !== "GET" && new URL(r.url()).pathname.endsWith(`/properties/${listing.id}`)),
      page.getByRole("button", { name: /save changes/i }).click(),
    ]);
    if (saved.status() !== 400) problems.push(`"${contact}": the save answered ${saved.status()}, expected 400`);
    const shown = page.locator("main").getByText(MESSAGE).first();
    if (!(await shown.waitFor({ timeout: 7000 }).then(() => true, () => false))) problems.push(`"${contact}": no "${MESSAGE}"`);
    if ((await description.getAttribute("aria-invalid")) !== "true") problems.push(`"${contact}": Description is not marked invalid`);
    const after = await manage();
    if (after.description !== before.description) problems.push(`"${contact}": the live description changed to "${after.description}"`);
    if (after.status !== "ACTIVE") problems.push(`"${contact}": status ${after.status}`);
  }
  expect(problems).toEqual([]);
  const events = await dataLayer.waitFor("publish_check_blocked", { count: 2 });
  expect(events.map((e) => e.params.check)).toEqual(["contact_details_in_text", "contact_details_in_text"]);
  expect(JSON.stringify(events), "the blocked text never goes to analytics").not.toMatch(/98765|example\.com/);
}));

const DUPLICATE = "You already have this home live.";
const CAPTION = "This photo's caption has contact details. Remove the caption: seekers reach you through Nivas.";

test(...check("trust.publish-check.duplicate-own", "UAT-217 web: changing a live listing's price to within 5 % of the same seller's other live home in that locality (same BHK and type) is refused form-level with \"You already have this home live.\"; no field is marked and the price stays", async ({ page, api, dataLayer }) => {
  const owner = await createRunAccount(api, "OWNER", "duplicate-own");
  await createRunListing(api, owner.token, "first of two homes");
  // The same locality, BHK and type, 40,000 a month: over 5 % from 33,000, so not (yet) a duplicate (DEC-99 c).
  const second = await createRunListing(api, owner.token, "second of two homes", { price: 40000 });
  const manage = () => api.get<{ price: number; status: string }>(`/properties/${second.id}/manage`, { bearer: owner.token });

  await signInWithEmail(page, owner.email, owner.password, `/dashboard/listings/${second.id}`);
  await dismissConsent(page);
  await page.getByLabel(/monthly rent|^price|rent \(₹\)/i).first().fill("33500");
  const [saved] = await Promise.all([
    page.waitForResponse((r) => r.request().method() !== "GET" && new URL(r.url()).pathname.endsWith(`/properties/${second.id}`)),
    page.getByRole("button", { name: /save changes/i }).click(),
  ]);
  const problems: string[] = [];
  if (saved.status() !== 400) problems.push(`the save answered ${saved.status()}, expected 400`);
  const alert = page.locator("main [role=alert]").filter({ hasText: DUPLICATE }).first();
  if (!(await alert.waitFor({ timeout: 7000 }).then(() => true, () => false))) problems.push(`no form-level "${DUPLICATE}"`);
  const invalid = await page.locator("main [aria-invalid=true]").evaluateAll((els) => els.map((el) => el.getAttribute("aria-label") ?? el.id ?? el.tagName));
  if (invalid.length) problems.push(`fields marked invalid for a form-level error: ${invalid.join(", ")}`);
  const after = await manage();
  if (after.price !== 40000 || after.status !== "ACTIVE") problems.push(`the live listing changed to ${after.price}, ${after.status}`);
  expect(problems).toEqual([]);
  const events = await dataLayer.waitFor("publish_check_blocked");
  expect(events.map((e) => e.params.check)).toEqual(["duplicate_own_listing"]);
}));

test(...check("trust.publish-check.caption", "UAT-217 web: a live listing whose photo caption holds a phone number cannot be saved: the photo says why and offers \"Remove this photo's caption\", which lets the save through", async ({ page, api, mock }) => {
  const owner = await createRunAccount(api, "OWNER", "caption-check");
  const listing = await createRunListing(api, owner.token, "photo caption check");
  // A caption the API took before captions were checked (review B1-W3-6); the form has no caption input.
  await mock.patchListing(listing.ref, { captions: ["Call 98765 43210 to visit"] });
  const manage = () => api.get<{ description: string; images: Array<{ caption: string | null }> }>(`/properties/${listing.id}/manage`, { bearer: owner.token });

  await signInWithEmail(page, owner.email, owner.password, `/dashboard/listings/${listing.id}`);
  await dismissConsent(page);
  const description = "Two bedrooms and two bathrooms; repainted this month, close to the metro.";
  await page.getByLabel(/^description$/i).fill(description);
  const save = () => Promise.all([
    page.waitForResponse((r) => r.request().method() !== "GET" && new URL(r.url()).pathname.endsWith(`/properties/${listing.id}`)),
    page.getByRole("button", { name: /save changes/i }).click(),
  ]);
  const [refused] = await save();
  const problems: string[] = [];
  if (refused.status() !== 400) problems.push(`the first save answered ${refused.status()}, expected 400`);
  if ((await refused.json().catch(() => ({})) as { errors?: Array<{ field: string }> }).errors?.[0]?.field !== "images[0].caption") problems.push("the API did not name images[0].caption");
  await expect(page.locator("main").getByText(CAPTION).first()).toBeVisible();
  if ((await manage()).description === description) problems.push("the refused edit reached the live listing");
  await page.getByRole("button", { name: "Remove this photo's caption" }).click();
  const [accepted] = await save();
  if (accepted.status() !== 200) problems.push(`the save after removing the caption answered ${accepted.status()}, expected 200`);
  const after = await manage();
  if (after.description !== description) problems.push("the description was not saved");
  if (after.images[0]?.caption) problems.push(`the caption is still "${after.images[0].caption}"`);
  if ((after.images?.length ?? 0) !== 2) problems.push(`${after.images?.length} photos after the save, expected 2`);
  expect(problems).toEqual([]);
}));
