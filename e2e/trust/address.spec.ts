import type { APIRequestContext } from "@playwright/test";

import { BASE_URL } from "../env";
import type { Api } from "../fixtures/api";
import { createRunListing } from "../fixtures/hostile";
import { check, expect, test } from "../fixtures/test";
import { createRunAccount, dismissConsent, signInWithEmail } from "../fixtures/ui";

/**
 * Private addresses (QA2-K, F-27, FE1-17): an owner's street line and exact
 * pin never reach a public surface (HTML, RSC payload, JSON-LD, OG tags,
 * search), even when the API slips them through; a verified seeker gets the
 * address with the reveal; an agent's public address is shown. Every listing
 * is one the run published, with a street name made up for the run.
 */

const MOCK_OTP = "123456";
/** More decimals than a private pin may have (about 1 km): 17.47 and 78.36 publicly. */
const EXACT = { latitude: 17.471234, longitude: 78.361234 };
const PRECISE_PIN = /17\.47\d|78\.36\d/;

/** Gives a run account a verified phone (§3.7); a seller needs one for "Show phone number" (DEC-64). */
async function verifyPhone(api: Api, token: string): Promise<void> {
  const mobile = `97${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
  await api.post("/auth/me/phone/request", { phone: mobile }, { bearer: token });
  await api.post("/auth/me/phone/verify", { phone: mobile, code: MOCK_OTP }, { bearer: token });
}

function streetName(): string {
  const letters = "bcdfghjklmnpqrstvwxz";
  let word = "Qv";
  for (let i = 0; i < 8; i += 1) word += letters[Math.floor(Math.random() * letters.length)];
  return word;
}

/** Everything public about a listing: its page (HTML with RSC payload, JSON-LD and OG tags) and the search API. */
async function publicSurfaces(request: APIRequestContext, api: Api, path: string): Promise<{ html: string; search: string }> {
  const res = await request.get(`${BASE_URL}${path}`, { maxRedirects: 0 });
  expect(res.status(), `GET ${path}`).toBe(200);
  const search = await api.fetch("GET", "/search", { params: { city: "hyderabad", listingType: "RENT", sort: "NEWEST", size: 100 } });
  return { html: await res.text(), search: await search.text() };
}

function addressProblems(surfaces: { html: string; search: string }, street: string): string[] {
  const problems: string[] = [];
  for (const [where, text] of Object.entries(surfaces)) {
    if (text.includes(street)) problems.push(`${where}: the street line "${street}"`);
    const pin = PRECISE_PIN.exec(text);
    if (pin) problems.push(`${where}: a pin with more than 2 decimals ("${text.slice(Math.max(0, pin.index - 20), pin.index + 20)}")`);
  }
  for (const block of surfaces.html.match(/<script type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/g) ?? []) {
    if (/streetAddress/.test(block)) problems.push("JSON-LD has a streetAddress");
  }
  return problems;
}

test(...check("trust.address.private", "UAT-219 an owner's private address: no street line and no pin finer than 2 decimals in the HTML, RSC payload, JSON-LD, OG tags or search; a verified seeker sees it after the reveal", async ({ page, api, request }) => {
  const owner = await createRunAccount(api, "OWNER", "private-address");
  // Before the page is first rendered: the seller's verified phone is part of the cached page.
  await verifyPhone(api, owner.token);
  const street = streetName();
  const listing = await createRunListing(api, owner.token, "private address", { ...EXACT, addressLine: `14, ${street} Road`, pincode: "500084" });
  expect(addressProblems(await publicSurfaces(request, api, listing.path), street)).toEqual([]);

  const seeker = await createRunAccount(api, "SEEKER", "address-reveal");
  await verifyPhone(api, seeker.token);
  await signInWithEmail(page, seeker.email, seeker.password, listing.path);
  await dismissConsent(page);
  const card = page.locator("#contact");
  await expect(card.getByText(`14, ${street} Road`), "the address before the reveal").toHaveCount(0);
  await card.getByRole("button", { name: /show (phone )?number|show phone/i }).first().click();
  await expect(card.getByText(new RegExp(`14, ${street} Road`))).toBeVisible();
}));

test(...check("trust.address.private-api-slip", "UAT-219 when the API slips a private address and exact pin into the listing detail, the page still publishes neither (FE1-17)", async ({ api, request, scenario }) => {
  const owner = await createRunAccount(api, "OWNER", "address-slip");
  const street = streetName();
  const listing = await createRunListing(api, owner.token, "address slip", { ...EXACT, addressLine: `9, ${street} Street`, pincode: "500084" });
  // Before the page's first request, so nothing is cached from a correct answer.
  await scenario({ seo: `leak-address@${listing.ref}` });
  const slipped = await api.get<{ addressLine: string | null; latitude: number }>(`/seo/listings/${listing.ref}`);
  expect(slipped.addressLine, "the scenario is on").toContain(street);
  const res = await request.get(`${BASE_URL}${listing.path}`, { maxRedirects: 0 });
  expect(res.status()).toBe(200);
  expect(addressProblems({ html: await res.text(), search: "" }, street)).toEqual([]);
}));

test(...check("trust.address.agent-public", "UAT-219 an agent's listing with the address set to Everyone shows the street line on the page", async ({ api, request }) => {
  const agent = await createRunAccount(api, "AGENT", "public-address");
  const street = streetName();
  const listing = await createRunListing(api, agent.token, "agent public address", { addressLine: `3, ${street} Cross`, addressVisibility: "PUBLIC" });
  const detail = await api.get<{ addressVisibility: string; addressLine: string | null }>(`/seo/listings/${listing.ref}`);
  expect(detail).toMatchObject({ addressVisibility: "PUBLIC", addressLine: `3, ${street} Cross` });
  const html = await (await request.get(`${BASE_URL}${listing.path}`, { maxRedirects: 0 })).text();
  const visible = html.replace(/<script[\s\S]*?<\/script>/g, " ");
  expect(visible.includes(`3, ${street} Cross`), "the public street line is shown on the page").toBe(true);
}));
