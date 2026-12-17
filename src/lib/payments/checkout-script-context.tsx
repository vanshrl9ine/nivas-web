"use client";

import { createContext, useContext } from "react";

const CheckoutScriptContext = createContext<string | null>(null);

/** Hands the server-resolved checkout script URL to the payment pages' client code. */
export function CheckoutScriptProvider({
  url,
  children,
}: {
  url: string | null;
  children: React.ReactNode;
}) {
  return <CheckoutScriptContext.Provider value={url}>{children}</CheckoutScriptContext.Provider>;
}

/** The checkout script URL, or null where payments are off (or outside a payment page). */
export function useCheckoutScriptUrl(): string | null {
  return useContext(CheckoutScriptContext);
}
