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
