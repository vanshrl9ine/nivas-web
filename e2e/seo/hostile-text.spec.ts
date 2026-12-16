import { API_URL, BASE_URL } from "../env";
import { check, expect, test } from "../fixtures/test";
import { createRunListing, leaksIn, markerDigits, markerMailbox, redactionBypasses, type HostileText } from "../fixtures/hostile";
import { createRunAccount } from "../fixtures/ui";

/**
 * The wave-2 privacy gate (reviews/wave2-gate.md) as runtime checks on a real build: a run seller's listing is
 * given hostile free text the way a backend without the contact-in-text check (BE1-18) keeps it (the mock's
 * `PATCH /__users` and `PATCH /__listings` controls, or the create body where the API only checks length),
 * and the listing page's server HTML (with the RSC payload, JSON-LD and meta tags) must hold none of it.
 * Each value carries its own marker, so a failure names the field and the spelling that got through.
 */

async function listingHtml(request: import("@playwright/test").APIRequestContext, path: string): Promise<string> {
  const res = await request.get(`${BASE_URL}${path}`, { maxRedirects: 0 });
  expect(res.status(), `GET ${path}`).toBe(200);
  return res.text();
}

test(...check("seo.privacy.hostile-seller-name", "W2-GATE-1 a seller whose name, agency or RERA number holds a phone or email never publishes it on the listing page", async ({ api, mock, request }) => {
  const agent = await createRunAccount(api, "AGENT", "hostile-name");
  const me = await api.get<{ id: string }>("/auth/me", { bearer: agent.token });
  const name = markerDigits();
  const agencyPhone = markerDigits();
  const agencyMail = markerMailbox();
  const rera = markerDigits();
  // identity keeps a one-word full name as it is, and agency and RERA number are unchecked free text.
  await mock.patchUser(me.id, { fullName: name, agencyName: `Sharma Realty ${agencyPhone} ${agencyMail}@example.com`, agentReraNumber: `call ${rera}` });
  const listing = await createRunListing(api, agent.token, "hostile seller name");
  const html = await listingHtml(request, listing.path);
  expect(leaksIn(html, [
    { label: "displayName", marker: name },
    { label: "agencyName phone", marker: agencyPhone },
    { label: "agencyName email", marker: agencyMail },
    { label: "reraNumber", marker: rera },
  ]), `${listing.path}: seller fields in the HTML or RSC payload`).toEqual([]);
}));

test(...check("seo.privacy.hostile-rera-id", "W2-GATE-2 a project RERA id holding a phone or email is not shown in the specs or the JSON-LD", async ({ api, request }) => {
  const owner = await createRunAccount(api, "OWNER", "hostile-rera");
  const phone = markerDigits();
  const mailbox = markerMailbox();
  // listing-service only checks the RERA id's length (@Size(max=64)).
  const listing = await createRunListing(api, owner.token, "hostile rera id", { reraId: `Call ${phone.slice(0, 5)} ${phone.slice(5)} ${mailbox}@y.in` });
  const html = await listingHtml(request, listing.path);
  expect(leaksIn(html, [{ label: "reraId phone", marker: phone }, { label: "reraId email", marker: mailbox }]),
    `${listing.path}: the RERA id's number or email in the HTML, RSC payload or JSON-LD`).toEqual([]);
}));

test(...check("seo.privacy.redaction-bypasses", "W2-GATE-3 phone numbers and emails spelled to dodge redaction stay out of the description, photo captions and address", async ({ api, mock, request }) => {
  const owner = await createRunAccount(api, "OWNER", "hostile-spelling");
  const listing = await createRunListing(api, owner.token, "hostile spellings");
  const inDescription = redactionBypasses();
  const inCaption = redactionBypasses();
  const inAddress = redactionBypasses().slice(0, 5);
  await mock.patchListing(listing.ref, {
    description: `A bright two-bedroom home. ${inDescription.map((h) => `Reach me on ${h.text}`).join(". ")}.`,
    captions: [null, inCaption.map((h) => h.text).join(" ")],
    addressVisibility: "PUBLIC",
    addressLine: `Plot 4, Kondapur ${inAddress.map((h) => h.text).join(" ")}`,
  });
  const html = await listingHtml(request, listing.path);
  expect(html, "the patched description is what the page renders").toContain("A bright two-bedroom home");
  const tagged = (where: string, list: HostileText[]) => list.map((h) => ({ label: `${where}, ${h.label}`, marker: h.marker }));
  expect(leaksIn(html, [...tagged("description", inDescription), ...tagged("caption", inCaption), ...tagged("address", inAddress)]),
    `${listing.path}: an obfuscated number or email survived redaction`).toEqual([]);
}));

test(...check("seo.privacy.hostile-image-url", "W2-GATE-7 a pasted photo URL whose query holds a phone number is not published in props, og:image or JSON-LD", async ({ api, request }) => {
  const owner = await createRunAccount(api, "OWNER", "hostile-image");
  const phone = markerDigits();
  // The API checks only the host of a pasted URL; its path and query are the seller's.
  const listing = await createRunListing(api, owner.token, "hostile image url", {
    images: [{ url: `${API_URL}/__img/b1r2k0a1/1.jpg?c=${phone}` }, { url: `${API_URL}/__img/b1r2k0a1/2.jpg` }],
  });
  const html = await listingHtml(request, listing.path);
  expect(leaksIn(html, [{ label: "image URL query", marker: phone }]), `${listing.path}: the photo URL's number is on the page`).toEqual([]);
}));
