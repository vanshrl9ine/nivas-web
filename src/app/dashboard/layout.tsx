import type { Metadata } from "next";

// A string title here would stop the root template reaching the pages below.
export const metadata: Metadata = { title: { default: "My listings", template: "%s — Nivas" } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
