import type { Metadata } from "next";

// An object, not a string: a string title would stop the template reaching
// /dashboard/orders/{id}, which then read just "Order" (PM-SELLER-12).
export const metadata: Metadata = {
  title: { default: "Orders and invoices", template: "%s | Nivas" },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
