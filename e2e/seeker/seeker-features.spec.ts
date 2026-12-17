import { API_URL, BASE_URL } from "../env";
import { runTitle } from "../fixtures/run";
import { check, expect, test } from "../fixtures/test";
import { createRunAccount, dismissConsent, organicListingLinks, refOf, signInWithEmail } from "../fixtures/ui";

/**
 * Seeker features (QA2-J, first part): the similar-homes rail and its failure
 * switch (UAT-191, UAT-192), the owner-only filter (UAT-202), empty states
 * (UAT-201) and the alert unsubscribe page (UAT-198). Scenario switches are
 * scoped with `@` to a listing only this test created, so other workers are
 * never affected.
 */

interface Detail {
  id: string;
  ref: string;
  status: string;
  listingType: string;
  city?: { slug: string } | string;
  citySlug?: string;
}

const citySlugOf = (d: Detail) => d.citySlug ?? (typeof d.city === "object" ? d.city?.slug : String(d.city ?? "").toLowerCase());

test(...check("seeker.similar-rail", "UAT-191 a listing's server HTML has a \"Similar homes\" rail of 2 to 8 live homes in its city and listing type, never itself", async ({ api, mock, request }) => {
  const { named } = await mock.fixtures();
  const listing = named.liveRentOwnerPrivate;
  const res = await request.get(`${BASE_URL}/properties/${listing.id}`, { maxRedirects: 5 });
  expect(res.status()).toBe(200);
  const html = await res.text();
  const at = html.indexOf(">Similar homes<");
  expect(at, "a \"Similar homes\" heading in the server HTML").toBeGreaterThan(-1);
  const section = html.slice(at, html.indexOf("</section>", at));
  const refs = [...new Set([...section.matchAll(/href="(\/properties\/[^"?#]+)"/g)].map((m) => refOf(m[1])))].filter(Boolean) as string[];
  const problems: string[] = [];
  if (refs.length < 2 || refs.length > 8) problems.push(`${refs.length} homes in the rail (want 2 to 8)`);
  if (refs.includes(listing.ref)) problems.push("the rail links to the listing itself");
  const self = await api.get<Detail>(`/properties/${listing.id}`);
  for (const ref of refs) {
    const other = await api.get<Detail>(`/properties/${ref}`);
    if (other.status !== "ACTIVE") problems.push(`${ref} is ${other.status}`);
    if (citySlugOf(other) !== citySlugOf(self)) problems.push(`${ref} is in ${citySlugOf(other)} (want ${citySlugOf(self)})`);
    if (other.listingType !== self.listingType) problems.push(`${ref} is ${other.listingType} (want ${self.listingType})`);
  }
  expect(problems).toEqual([]);
}));

test(...check("seeker.similar-failure", "UAT-192 when /similar is slow and then fails, the listing page is still 200 and complete, without the rail", async ({ api, scenario, request }) => {
  // A listing no page has rendered yet, so its ISR copy is built while the switch is on.
  const owner = await createRunAccount(api, "OWNER", "similar-failure");
  const created = await api.post<{ id: string }>("/properties", {
    title: runTitle("2 BHK whose similar homes fail"),
    description: "Two bedrooms and two bathrooms; the e2e run makes its similar homes fail.",
    listingType: "RENT", propertyType: "APARTMENT", price: 31000, bedrooms: 2, bathrooms: 2, carpetAreaSqft: 900,
    city: "Hyderabad", localitySlug: "hyderabad-madhapur", state: "Telangana", latitude: 17.448, longitude: 78.391,
    images: [{ url: `${API_URL}/__img/b1r2k0a1/1.jpg` }],
  }, { bearer: owner.token });
  await api.json("PATCH", `/properties/${created.id}/status`, { bearer: owner.token, data: { status: "ACTIVE" } });
  await scenario({ similar: `slow-then-500@${created.id}` });
  const started = Date.now();
  const res = await request.get(`${BASE_URL}/properties/${created.id}`, { maxRedirects: 5 });
  const took = Date.now() - started;
  const html = await res.text();
  const problems: string[] = [];
  if (res.status() !== 200) problems.push(`status ${res.status()} (want 200)`);
  if (!/<h1[\s>]/.test(html)) problems.push("no h1");
  if (!/₹\s?31,000/.test(html)) problems.push("no price");
  if (html.includes(">Similar homes<")) problems.push("the rail is rendered although /similar failed");
  if (took > 10_000) problems.push(`the page took ${took} ms`);
  expect(problems).toEqual([]);
}));

test(...check("seeker.owner-only", "UAT-202 \"Owner only (no brokerage)\" puts sellerType=OWNER in the URL, shows only owners' homes, the API's count, and seller_type on search", async ({ page, api, dataLayer }) => {
  await page.goto("/search?city=bengaluru&listingType=RENT");
  await dismissConsent(page);
  await page.locator("main a[href*='/properties/']").first().waitFor();
  await page.getByRole("checkbox", { name: /owner only/i }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/sellerType=OWNER/);
  await page.waitForLoadState("load");
  await page.waitForTimeout(1_000);
  const problems: string[] = [];
  const api_ = await api.get<{ results: { totalElements: number; content: Array<{ ref: string; sellerType: string }> } }>("/search", {
    params: { city: "bengaluru", listingType: "RENT", sellerType: "OWNER" },
  });
  const owners = new Set(api_.results.content.map((l) => l.ref));
  for (const link of await organicListingLinks(page)) {
    const ref = refOf(link.href);
    if (ref && !owners.has(ref)) problems.push(`${ref} is shown but is not an owner's home in the API page`);
  }
  const total = String(api_.results.totalElements);
  // "<strong>12</strong> listings": read the rendered text, where the number and the noun may touch.
  if (!new RegExp(`(^|\\D)${total}\\s*(homes?|listings?|results?|propert)`, "i").test(await page.locator("main").innerText())) {
    problems.push(`the page does not show the API's count ${total}`);
  }
  const searches = await dataLayer.events("search");
  if (!searches.some((e) => String(e.params.seller_type ?? "").toLowerCase() === "owner")) problems.push("no search event with seller_type owner");
  expect(problems).toEqual([]);
}));

test(...check("seeker.empty-states", "UAT-201 a fresh seeker's /shortlist, /saved-searches and /notifications explain themselves and link to search", async ({ page, api }) => {
  const seeker = await createRunAccount(api, "SEEKER", "empty-states");
  await signInWithEmail(page, seeker.email, seeker.password, "/shortlist");
  await dismissConsent(page);
  const problems: string[] = [];
  for (const path of ["/shortlist", "/saved-searches", "/notifications"]) {
    await page.goto(path);
    const main = page.locator("main").first();
    await main.waitFor();
    await page.waitForLoadState("load");
    await page.waitForTimeout(1_000);
    const text = ((await main.textContent()) ?? "").replace(/\s+/g, " ");
    if (text.length < 60) problems.push(`${path}: only "${text}"`);
    if ((await main.locator("a[href^='/search'], a[href^='/city/'], a[href^='/rent/'], a[href^='/buy/']").count()) === 0) problems.push(`${path}: no link to search`);
  }
  expect(problems).toEqual([]);
}));

test(...check("seeker.unsubscribe", "UAT-198 the unsubscribe link's page changes nothing on GET, turns the search's alerts off on its button, and refuses a tampered token", async ({ page, api }) => {
  const seeker = await createRunAccount(api, "SEEKER", "unsubscribe");
  const saved = await api.post<{ id: string; name: string }>("/saved-searches", {
    name: runTitle("alerts to turn off"),
    criteria: { city: "pune", listingType: "RENT" },
    alertFrequency: "INSTANT",
  }, { bearer: seeker.token });
  const frequency = async () =>
    (await api.get<Array<{ id: string; alertFrequency: string }>>("/saved-searches", { bearer: seeker.token })).find((s) => s.id === saved.id)?.alertFrequency;
  const { token } = await api.get<{ token: string }>("/__tokens", { params: { purpose: "unsub", savedSearchId: saved.id } });

  await page.goto(`/alerts/unsubscribe?t=${encodeURIComponent(token)}`);
  await dismissConsent(page);
  const button = page.getByRole("button", { name: "Unsubscribe from this search" });
  await expect(button).toBeVisible();
  await expect(page.getByText(saved.name).first()).toBeVisible();
  expect(await frequency(), "opening the link changes nothing").toBe("INSTANT");
  await button.click();
  await expect(page.getByRole("status").filter({ hasText: /won't get more alerts|won’t get more alerts/i })).toBeVisible();
  expect(await frequency()).toBe("OFF");

  await page.goto(`/alerts/unsubscribe?t=${encodeURIComponent(`${token.slice(0, -3)}abc`)}`);
  await expect(page.getByText(/this unsubscribe link doesn['’]t work any more/i)).toBeVisible();
  await expect(page.getByRole("button", { name: /unsubscribe/i })).toHaveCount(0);
}));
