import type { Metadata } from "next";

import { checkoutScriptUrl } from "@/lib/payments/checkout-script";
import { CheckoutScriptProvider } from "@/lib/payments/checkout-script-context";

export const metadata: Metadata = { title: "Order" };

/** Resolves the checkout script on the server, so its default URL never ships to the browser. */
export default function Layout({ children }: { children: React.ReactNode }) {
  return <CheckoutScriptProvider url={checkoutScriptUrl()}>{children}</CheckoutScriptProvider>;
}
