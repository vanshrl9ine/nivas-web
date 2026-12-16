import { PAID_PLANS } from "../env";
import { createRunListing } from "../fixtures/hostile";
import { check, expect, test } from "../fixtures/test";
import { createRunAccount, dismissConsent, signInWithEmail } from "../fixtures/ui";

/**
 * Paid plans off (QA2-K, F-12, UAT-178): the e2e build has no
 * `NEXT_PUBLIC_PAID_PLANS`. The plans page says "coming soon", shows no price
 * and no Buy, asks for no package or checkout, is noindex,nofollow, and a new
 * owner can still list a home for free. `journey.billing.plans-flag` (UAT-184)
 * and `npm run e2e:no-checkout` cover the Buy button and the bundles.
 */

test(...check("money.plans-off", "UAT-178 paid plans off: \"Paid plans are coming soon\", no price, no Buy, no package or checkout request, noindex,nofollow; a new owner still lists a home for free", async ({ page, api }) => {
  const owner = await createRunAccount(api, "OWNER", "plans-off");
  if (PAID_PLANS) {
    // A build with paid plans on (E2E_PAID_PLANS=true): the notice must be gone; the paid journeys check the rest.
    await signInWithEmail(page, owner.email, owner.password, "/dashboard/plans");
    await expect(page.getByText("Paid plans are coming soon")).toHaveCount(0);
    return;
  }
  const asked: string[] = [];
  page.on("request", (r) => {
    if (/\/api\/v1\/(packages|orders\/checkout|checkout)|checkout\.razorpay\.com|\/__checkout/.test(r.url())) asked.push(`${r.method()} ${r.url()}`);
  });
  await signInWithEmail(page, owner.email, owner.password, "/dashboard/plans");
  await dismissConsent(page);
  await expect(page.getByText("Paid plans are coming soon")).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex,\s*nofollow/);
  const main = page.locator("main");
  await expect(main.getByRole("button", { name: /buy|pay|checkout|upgrade/i })).toHaveCount(0);
  expect(await main.innerText(), "no price on the plans page").not.toMatch(/₹\s*\d/);
  await page.waitForTimeout(1000);
  expect(asked, "no package list or checkout is requested").toEqual([]);

  await main.getByRole("link", { name: "List a home for free" }).click();
  await expect(page).toHaveURL(/\/dashboard\/listings\/new/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const listing = await createRunListing(api, owner.token, "free listing with plans off");
  const mine = await api.get<{ content: Array<{ id: string; status: string }> }>("/properties/mine", { bearer: owner.token });
  expect(mine.content.find((l) => l.id === listing.id)?.status, "the free listing is live").toBe("ACTIVE");
}));
