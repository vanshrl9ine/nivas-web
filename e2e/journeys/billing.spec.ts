import { ACCOUNTS } from "../fixtures/accounts";
import { PAID_PLANS } from "../env";
import { check, expect, test } from "../fixtures/test";
import { signInWithEmail } from "../fixtures/ui";

/**
 * Billing journeys (QA2-D `billing.spec.ts`). The e2e build runs with
 * `NEXT_PUBLIC_PAID_PLANS` off (`E2E_PAID_PLANS` unset), so the default run
 * proves no checkout is reachable; the flag-on journeys (stub gateway, FE2-13)
 * run against a build with the flag on and `E2E_PAID_PLANS=true`.
 */

test(...check("journey.billing.plans-flag", "UAT-184 paid plans off: \"coming soon\" and no Buy button; on: packages can be bought", async ({ page }) => {
  const owner = ACCOUNTS.owner;
  await signInWithEmail(page, owner.email!, owner.password, "/dashboard/plans");
  await expect(page).toHaveURL(/\/dashboard\/plans/);
  const buy = page.getByRole("button", { name: /^(buy|create order|pay|checkout)/i }).or(page.getByRole("link", { name: /^(buy|checkout)/i }));
  const comingSoon = page.getByText(/paid plans are coming soon/i).first();
  if (PAID_PLANS) {
    await expect(buy.first()).toBeVisible();
    await expect(comingSoon).toHaveCount(0);
  } else {
    await expect(comingSoon).toBeVisible();
    await expect(buy).toHaveCount(0);
  }
}));
