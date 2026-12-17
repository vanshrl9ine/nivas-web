import { createRunListing } from "../fixtures/hostile";
import { check, expect, test } from "../fixtures/test";
import { createRunAccount, dismissConsent, signInWithEmail } from "../fixtures/ui";

/**
 * A boost on a listing held for review (DEC-96, DEC-100 a, fe2 fb5ca25): the
 * order page says the boost is paused and that the days it is not shown are
 * credited; once the listing is back, the held days come back as a credit note
 * that reads "Not shown during review". The hold is the mock's (three verified
 * reports would cause the same), backdated two days so there is something to
 * credit; the boost is paid through the stub gateway.
 */

interface Order {
  id: string;
  placements: Array<{ placementId: string; status: string; pausedFrom: string | null }>;
  creditNotes: Array<{ number: string; reason: string }>;
}

const DAY_MS = 24 * 3600 * 1000;
const istDay = (offsetDays = 0) => new Date(Date.now() + 5.5 * 3600 * 1000 + offsetDays * DAY_MS).toISOString().slice(0, 10);
const shown = (day: string) => new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(day));

async function heldBoost(api: import("../fixtures/api").Api, mock: import("../fixtures/api").MockControl, label: string) {
  const owner = await createRunAccount(api, "OWNER", label);
  const listing = await createRunListing(api, owner.token, "boosted, then held for review");
  const checkout = await api.post<{ orderId: string; gatewayOrderId: string }>("/checkout", { packageCode: "BOOST_SEARCH", listingId: listing.id }, { bearer: owner.token });
  await api.post("/__checkout/capture", { gatewayOrderId: checkout.gatewayOrderId });
  const order = () => api.get<Order>(`/orders/${checkout.orderId}`, { bearer: owner.token });
  // Bought five days ago; held for the last two.
  await mock.patchPlacement((await order()).placements[0].placementId, { startsOn: istDay(-5) });
  const heldSince = istDay(-2);
  await mock.patchListing(listing.ref, { status: "PENDING_REVIEW", heldSince });
  return { owner, listing, orderId: checkout.orderId, order, heldSince };
}

test(...check("money.review-hold", "UAT-170 DEC-96: while its listing is held for review a boost reads \"Paused while this listing is reviewed (since …). Days it is not shown are credited.\" and stays Live; once restored the note is gone and a credit note reads \"Not shown during review\"", async ({ page, api, mock }) => {
  const { owner, listing, orderId, order, heldSince } = await heldBoost(api, mock, "review-hold");
  const problems: string[] = [];
  if ((await order()).placements[0].pausedFrom !== heldSince) problems.push("the order does not say the boost is paused");

  await signInWithEmail(page, owner.email, owner.password, `/dashboard/orders/${orderId}`);
  await dismissConsent(page);
  const paused = page.locator("[data-review-hold]");
  await expect(paused).toHaveText(`Paused while this listing is reviewed (since ${shown(heldSince)}). Days it is not shown are credited.`);
  const card = page.locator("section").filter({ has: paused });
  if (!(await card.getByText("Live", { exact: true }).first().isVisible())) problems.push("the paused boost is not shown as Live");
  if (await page.getByText("Credit notes").isVisible()) problems.push("a credit note before the listing is back");

  await api.post(`/admin/listings/${listing.id}/restore`, undefined, { as: "admin" });
  const notes = (await order()).creditNotes;
  if (notes.length !== 1 || notes[0].reason !== "REVIEW_HOLD") problems.push(`credit notes after the restore: ${JSON.stringify(notes)}`);
  await page.reload();
  await expect(page.getByText("Credit notes")).toBeVisible();
  const row = page.locator("li").filter({ hasText: notes[0]?.number ?? "NIVCN" }).first();
  await expect(row).toContainText("Not shown during review");
  if (await paused.count()) problems.push("the paused note is still shown after the restore");
  expect(problems).toEqual([]);
}));

test(...check("money.credit-note-amount", "UAT-170 a credit note on the order page shows how much was credited in rupees", async ({ page, api, mock }) => {
  const { owner, listing, orderId } = await heldBoost(api, mock, "credit-amount");
  await api.post(`/admin/listings/${listing.id}/restore`, undefined, { as: "admin" });
  await signInWithEmail(page, owner.email, owner.password, `/dashboard/orders/${orderId}`);
  await dismissConsent(page);
  const row = page.locator("li").filter({ hasText: "Not shown during review" }).first();
  await expect(row).toBeVisible();
  // The amount is the row's last figure: "₹1,234.00", never "—".
  await expect(row, "the credit note's amount").toContainText(/₹\s?[\d,]+\.\d{2}/, { timeout: 5_000 });
}));
