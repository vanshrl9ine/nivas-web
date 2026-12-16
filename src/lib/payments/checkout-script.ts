import "server-only";

import { isFlagOn } from "@/lib/flags";
import { DEFAULT_CHECKOUT_URL } from "@/lib/security/headers";

/**
 * The payment checkout script's URL, resolved on the server (W2-QA2-FE2-5):
 * `NEXT_PUBLIC_RAZORPAY_CHECKOUT_URL`, or the gateway's default, and null
 * while paid plans are off. The default lives only in server code, so no
 * browser bundle names the gateway when paid plans are off; the pages that
 * take payments hand the URL to the browser through `CheckoutScriptProvider`.
 */
export function checkoutScriptUrl(
  env: Readonly<Record<string, string | undefined>> = process.env,
): string | null {
  if (!isFlagOn(env.NEXT_PUBLIC_PAID_PLANS)) return null;
  return env.NEXT_PUBLIC_RAZORPAY_CHECKOUT_URL?.trim() || DEFAULT_CHECKOUT_URL;
}
