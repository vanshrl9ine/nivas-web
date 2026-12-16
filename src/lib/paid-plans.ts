/**
 * Paid plans are switched on by one public flag (DEC-04): until a real
 * payment gateway passes UAT, the plans page shows no prices and no Buy
 * buttons, and nothing in the product asks a seller to upgrade. Free listing
 * works the same either way.
 *
 * `process.env.NEXT_PUBLIC_PAID_PLANS` is written out in full so Next inlines
 * it at build time; the same truthy spellings as the security headers.
 */
import { isFlagOn } from "@/lib/security/headers";

export function paidPlansEnabled(value: string | undefined = process.env.NEXT_PUBLIC_PAID_PLANS) {
  return isFlagOn(value);
}

export const PAID_PLANS_COMING_SOON = "Paid plans are coming soon";

export const PAID_PLANS_COMING_SOON_DETAIL =
  "Listing on Nivas is free. Plans with more live listings and ways to promote a home are on their way; we'll tell you when they open.";
