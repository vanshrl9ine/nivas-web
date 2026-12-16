import type { Metadata } from "next";

import { ROBOTS_PRIVATE } from "@/lib/seo/metadata";

export const metadata: Metadata = {
  title: "Alert emails",
  // Private: reached from a personal email link; never indexed (FE2-15).
  robots: ROBOTS_PRIVATE,
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
