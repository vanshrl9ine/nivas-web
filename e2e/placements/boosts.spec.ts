import { ACCOUNTS } from "../fixtures/accounts";
import { API_URL, PAID_PLANS } from "../env";
import type { Api } from "../fixtures/api";
import { runTitle } from "../fixtures/run";
import { check, expect, test } from "../fixtures/test";
import { createRunAccount, dismissConsent, signInWithEmail } from "../fixtures/ui";

/**
 * Boosts on the seller side (QA2-I, F-09; FE2-16): which listings can be
 * boosted (UAT-169, API part) and moving a live boost when its listing is
 * closed (UAT-170). Everything runs on an owner the run creates, in
 * Hyderabad, where the mock sells SEARCH_TOP with free slots; each boost is
 * ended at the end so no run placement is left serving.
 */

interface Placement {
  placementId: string;
  listingId: string;
  listingRef?: string;
  surface: string;
  status: string;
  endsOn: string;
}

// `price`: two listings of one seller in one locality must be over 5 % apart, or the second is the
// seller's own duplicate (duplicate_own_listing, DEC-99 c).
async function liveListing(api: Api, token: string, what: string, city: { city: string; state: string; localitySlug: string; lat: number; lng: number }, price = 30000): Promise<{ id: string; ref: string; title: string }> {
  const title = runTitle(what);
  const created = await api.post<{ id: string }>("/properties", {
    title,
    description: "Two bedrooms and two bathrooms; posted by the e2e run to test boosts.",
    listingType: "RENT",
    propertyType: "APARTMENT",
    price,
    bedrooms: 2,
    bathrooms: 2,
    carpetAreaSqft: 900,
    city: city.city,
    localitySlug: city.localitySlug,
    state: city.state,
    latitude: city.lat,
    longitude: city.lng,
    images: [{ url: `${API_URL}/__img/b1r2k0a1/1.jpg` }],
  }, { bearer: token });
  await api.json("PATCH", `/properties/${created.id}/status`, { bearer: token, data: { status: "ACTIVE" } });
  const mine = await api.get<{ content: Array<{ id: string; ref: string }> }>("/properties/mine", { bearer: token, params: { size: 100 } });
  return { id: created.id, ref: mine.content.find((l) => l.id === created.id)!.ref, title };
}

const HYDERABAD = { city: "Hyderabad", state: "Telangana", localitySlug: "hyderabad-madhapur", lat: 17.448, lng: 78.391 };
const PUNE = { city: "Pune", state: "Maharashtra", localitySlug: "pune-baner", lat: 18.559, lng: 73.786 };

/** Buys BOOST_SEARCH for a listing and pays it through the stub gateway; returns the live placement. */
async function buyBoost(api: Api, token: string, listingId: string): Promise<Placement> {
  const order = await api.post<{ orderId: string; gatewayOrderId: string }>("/checkout", { packageCode: "BOOST_SEARCH", listingId }, { bearer: token });
  await api.post("/__checkout/capture", { gatewayOrderId: order.gatewayOrderId });
  const mine = await api.get<Placement[]>("/placements/mine", { bearer: token });
  const live = mine.find((p) => p.listingId === listingId && p.status === "LIVE");
  expect(live, "the paid boost is live").toBeTruthy();
  return live!;
}

test(...check("placement.boost-eligibility", "UAT-169 only the seller's own live listings can be boosted: a draft and another seller's listing are 400 listing_not_eligible", async ({ api }) => {
  const owner = await createRunAccount(api, "OWNER", "boost-eligibility");
  const other = await createRunAccount(api, "OWNER", "boost-eligibility-other");
  const draft = await api.post<{ id: string }>("/properties", {
    title: runTitle("2 BHK draft that cannot be boosted"),
    description: "A listing the e2e run takes back to a draft.",
    listingType: "RENT", propertyType: "APARTMENT", price: 30000, bedrooms: 2, bathrooms: 2, carpetAreaSqft: 900,
    city: HYDERABAD.city, localitySlug: HYDERABAD.localitySlug, state: HYDERABAD.state, latitude: HYDERABAD.lat, longitude: HYDERABAD.lng,
    images: [{ url: `${API_URL}/__img/b1r2k0a1/1.jpg` }],
  }, { bearer: owner.token });
  // POST publishes; taking it back to a draft is the seller's own status change.
  await api.json("PATCH", `/properties/${draft.id}/status`, { bearer: owner.token, data: { status: "DRAFT" } });
  const theirs = await liveListing(api, other.token, "2 BHK of another seller", HYDERABAD);
  const problems: string[] = [];
  for (const [what, listingId] of [["a draft", draft.id], ["another seller's listing", theirs.id]] as const) {
    const res = await api.fetch("POST", "/checkout", { bearer: owner.token, data: { packageCode: "BOOST_SEARCH", listingId } });
    const body = (await res.json().catch(() => ({}))) as { code?: string };
    if (res.status() !== 400 || body.code !== "listing_not_eligible") problems.push(`${what}: ${res.status()} ${body.code ?? ""} (want 400 listing_not_eligible)`);
  }
  expect(problems).toEqual([]);
}));

test(...check("placement.move-on-close", "UAT-170 closing a boosted listing warns with the boost and its end date, moves it to another live listing in the city with the same end date; other cities and sellers are refused", async ({ page, api }) => {
  test.setTimeout(120_000);
  const owner = await createRunAccount(api, "OWNER", "boost-move");
  const p1 = await liveListing(api, owner.token, "2 BHK boosted then closed", HYDERABAD);
  const p2 = await liveListing(api, owner.token, "2 BHK that takes the boost", HYDERABAD, 34000);
  const pune = await liveListing(api, owner.token, "2 BHK in another city", PUNE);
  const boost = await buyBoost(api, owner.token, p1.id);
  const problems: string[] = [];
  try {
    await signInWithEmail(page, owner.email, owner.password, `/dashboard/listings/${p1.id}`);
    await dismissConsent(page);
    await page.getByRole("button", { name: /close listing/i }).first().click();
    const dialog = page.getByRole("dialog", { name: /close this listing/i });
    const warning = dialog.locator("[data-live-boost]").first();
    await expect(warning).toBeVisible();
    const summary = (await warning.textContent()) ?? "";
    if (!/until\s+\d/.test(summary)) problems.push(`the warning "${summary.slice(0, 80)}" gives no end date`);
    await warning.getByRole("button", { name: /^move .* boost$/i }).click();
    const move = page.getByRole("dialog", { name: /move this boost/i });
    await move.locator("#move-target").click();
    await page.getByRole("option", { name: new RegExp(p2.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) }).click();
    await move.getByRole("button", { name: /^move boost$/i }).click();
    await expect(move).toBeHidden();

    const after = (await api.get<Placement[]>("/placements/mine", { bearer: owner.token })).find((p) => p.placementId === boost.placementId);
    if (after?.listingId !== p2.id) problems.push(`the boost is on ${after?.listingId} (want ${p2.id})`);
    if (after?.endsOn !== boost.endsOn) problems.push(`end date ${after?.endsOn} (want ${boost.endsOn}, unchanged)`);
    const served = await api.get<{ top: Array<{ listing: { ref: string } }> }>("/search/promoted", { params: { city: "hyderabad", listingType: "RENT", bedrooms: 2, surfaces: "SEARCH_TOP" } });
    const refs = served.top.map((t) => t.listing.ref);
    if (!refs.includes(p2.ref)) problems.push("the new listing is not served in SEARCH_TOP");
    if (refs.includes(p1.ref)) problems.push("the closed listing is still served");

    const toPune = await api.fetch("POST", `/placements/${boost.placementId}/move`, { bearer: owner.token, data: { targetListingId: pune.id } });
    if (toPune.status() !== 409) problems.push(`move to Pune: ${toPune.status()} (want 409)`);
    const stranger = await createRunAccount(api, "OWNER", "boost-move-other");
    const theirs = await liveListing(api, stranger.token, "2 BHK of a stranger", HYDERABAD);
    const toTheirs = await api.fetch("POST", `/placements/${boost.placementId}/move`, { bearer: owner.token, data: { targetListingId: theirs.id } });
    if (![403, 404].includes(toTheirs.status())) problems.push(`move to another seller's listing: ${toTheirs.status()} (want 403 or 404)`);
  } finally {
    await api.fetch("POST", `/placements/${boost.placementId}/end`, { bearer: owner.token, data: {} });
  }
  expect(problems).toEqual([]);
}));

test(...check("placement.release-gate", "UAT-141 web, PL-10 the plans page offers exactly the packages on sale (every surface live), and nothing with paid plans off", async ({ page, api }) => {
  const packages = await api.get<Array<{ code: string; name: string; pricePaise: number; surfaces?: string[] }>>("/packages");
  const { liveSurfaces } = await api.get<{ liveSurfaces: string[] }>("/__scenario");
  const problems: string[] = [];
  for (const p of packages) {
    const off = (p.surfaces ?? []).filter((s) => !liveSurfaces.includes(s));
    if (off.length) problems.push(`/packages sells ${p.code} although ${off.join(", ")} is not live`);
  }
  const owner = ACCOUNTS.owner;
  await signInWithEmail(page, owner.email!, owner.password, "/dashboard/plans");
  await dismissConsent(page);
  await page.locator("main").first().waitFor();
  await page.waitForLoadState("load");
  await page.waitForTimeout(1_000);
  const buy = page.locator("main").getByRole("button", { name: /^(buy|extend)$/i });
  if (PAID_PLANS) {
    const paid = packages.filter((p) => p.pricePaise > 0);
    await expect(buy.first()).toBeVisible();
    if ((await buy.count()) !== paid.length) problems.push(`${await buy.count()} Buy buttons for ${paid.length} packages on sale`);
    for (const p of paid) {
      if (!(await page.getByText(p.name, { exact: true }).first().isVisible().catch(() => false))) problems.push(`${p.name} is on sale but not offered`);
    }
  } else if ((await buy.count()) > 0) {
    problems.push("paid plans are off but a package can be bought");
  }
  expect(problems).toEqual([]);
}));
