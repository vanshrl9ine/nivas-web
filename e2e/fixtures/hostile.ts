import { API_URL } from "../env";
import type { Api } from "./api";
import { runTitle } from "./run";

/**
 * Hostile seller free text for the wave-2 privacy gate (W2-GATE-1…7): a run
 * seller's listing whose free-text fields carry phone numbers and email
 * addresses the way a backend without the contact-in-text check (BE1-18)
 * keeps them, and a finder that looks for those numbers in a page however
 * they are spaced, escaped or written.
 *
 * Every marker is unique to the call (10 random digits starting 97, or a
 * `leak…` mailbox), so a hit is always this test's value, never a fixture's.
 */

/** A 10-digit mobile no fixture uses (97…). */
export function markerDigits(): string {
  return `97${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
}

/** A mailbox name unique to the call; the finder looks for it on its own, whatever surrounds it. */
export function markerMailbox(): string {
  return `leak${Math.random().toString(36).slice(2, 9)}`;
}

const DEVANAGARI = "०१२३४५६७८९";

/** One hostile spelling and the marker that must never reach the page. */
export interface HostileText {
  label: string;
  text: string;
  marker: string;
}

/**
 * The spellings the gate found `redactContactDetails` let through (W2-GATE-3), each with its own marker:
 * odd separators between the two halves of a number, a zero-width space, Devanagari and full-width digits,
 * and an email written with a spaced or spelled-out "@".
 */
export function redactionBypasses(): HostileText[] {
  const phone = (label: string, spell: (d: string) => string): HostileText => {
    const d = markerDigits();
    return { label, text: spell(d), marker: d };
  };
  const mail = (label: string, spell: (m: string) => string): HostileText => {
    const m = markerMailbox();
    return { label, text: spell(m), marker: m };
  };
  return [
    phone("5 - 5", (d) => `${d.slice(0, 5)} - ${d.slice(5)}`),
    phone("5 -- 5", (d) => `${d.slice(0, 5)} -- ${d.slice(5)}`),
    phone("5 / 5", (d) => `${d.slice(0, 5)} / ${d.slice(5)}`),
    phone("5_5", (d) => `${d.slice(0, 5)}_${d.slice(5)}`),
    phone("5 , 5", (d) => `${d.slice(0, 5)} , ${d.slice(5)}`),
    phone("zero-width space", (d) => `${d.slice(0, 5)}​${d.slice(5)}`),
    phone("Devanagari digits", (d) => [...d].map((c) => DEVANAGARI[Number(c)]).join("")),
    phone("full-width digits", (d) => [...d].map((c) => String.fromCharCode(0xff10 + Number(c))).join("")),
    mail("spaced @", (m) => `${m} @ gmail.com`),
    mail("[at] [dot]", (m) => `${m} [at] gmail [dot] com`),
    mail("(at)", (m) => `${m}(at)gmail.com`),
  ];
}

/**
 * Text as a reader or a parser of the page would take it: JSON and HTML escapes undone, NFKC (full-width
 * digits), any Unicode decimal digit as ASCII, zero-width and format characters dropped, and digits joined
 * across up to four non-letter characters, so "97123 - 45678" or "97123\\u00a045678" reads 9712345678.
 */
export function normaliseForLeaks(raw: string): string {
  let text = raw
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&nbsp;/g, " ")
    .normalize("NFKC")
    .replace(/[\p{Cf}]/gu, "");
  // NFKC already made full-width and mathematical digits ASCII; other scripts' digits (Devanagari ०…९) are ten
  // consecutive code points after a non-digit, so a digit's value is its distance from the block's zero.
  text = text.replace(/[^\x00-\x7f]/gu, (c) => {
    if (!/\p{Nd}/u.test(c)) return c;
    const code = c.codePointAt(0)!;
    let value = 0;
    while (value < 9 && /\p{Nd}/u.test(String.fromCodePoint(code - value - 1))) value++;
    return String(value);
  });
  return text.replace(/(\d)[^\p{L}\d]{1,4}(?=\d)/gu, "$1");
}

/** The markers found in the text, each with a little context ("label: …context…"). */
export function leaksIn(raw: string, hostile: Array<Pick<HostileText, "label" | "marker">>): string[] {
  const text = normaliseForLeaks(raw);
  const lower = text.toLowerCase();
  const found: string[] = [];
  for (const { label, marker } of hostile) {
    const at = lower.indexOf(marker.toLowerCase());
    if (at >= 0) found.push(`${label} (${marker}): "…${text.slice(Math.max(0, at - 60), at + marker.length + 20)}…"`);
  }
  return found;
}

/** A live listing of a run seller's, created through the API, published, with its public path. */
export interface RunListing {
  id: string;
  ref: string;
  slug: string;
  path: string;
}

/**
 * Creates and publishes a Hyderabad rental for the seller with the token. `extra` goes into the create body as
 * it is (a pasted photo URL, a RERA id: the API only checks their length, as listing-service does).
 *
 * An independent house, not a flat: the SEO suite compares the "flats" and office landings of the three biggest
 * cities (Hyderabad among them) with the live search, and their pages are cached for 300 s, so run listings of
 * those kinds appearing mid-run would make the counts disagree. A rented house is on no landing it crawls.
 */
export async function createRunListing(api: Api, token: string, what: string, extra: Record<string, unknown> = {}): Promise<RunListing> {
  const created = await api.post<{ id: string }>("/properties", {
    title: runTitle(what),
    description: "Two bedrooms and two bathrooms; the e2e run checks a seller's free text never reaches the page.",
    listingType: "RENT",
    propertyType: "INDEPENDENT_HOUSE",
    price: 33000,
    bedrooms: 2,
    bathrooms: 2,
    carpetAreaSqft: 870,
    city: "Hyderabad",
    localitySlug: "hyderabad-kondapur",
    state: "Telangana",
    latitude: 17.47,
    longitude: 78.36,
    images: [{ url: `${API_URL}/__img/b1r2k0a1/1.jpg` }, { url: `${API_URL}/__img/b1r2k0a1/2.jpg` }],
    ...extra,
  }, { bearer: token });
  await api.json("PATCH", `/properties/${created.id}/status`, { bearer: token, data: { status: "ACTIVE" } });
  const mine = await api.get<{ content: Array<{ id: string; ref: string; slug: string }> }>("/properties/mine", { bearer: token, params: { size: 100 } });
  const live = mine.content.find((l) => l.id === created.id);
  if (!live) throw new Error(`the new listing ${created.id} is not in /properties/mine`);
  return { id: live.id, ref: live.ref, slug: live.slug, path: `/properties/${live.slug}-${live.ref}` };
}
