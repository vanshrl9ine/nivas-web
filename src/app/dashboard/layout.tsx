import type { Metadata } from "next";

import { ROBOTS_PRIVATE } from "@/lib/seo/metadata";

// A string title here would stop the root template reaching the pages below.
export const metadata: Metadata = {
  title: { default: "My listings", template: "%s — Nivas" },
  // Private: never indexed, links not followed (FE2-02, tech-design §3.3).
  robots: ROBOTS_PRIVATE,
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
