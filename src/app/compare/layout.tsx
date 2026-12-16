import type { Metadata } from "next";

import { ROBOTS_PRIVATE } from "@/lib/seo/metadata";

export const metadata: Metadata = {
  title: "Compare homes",
  // Personal and unbounded (any set of ids): never indexed, disallowed in robots.txt.
  robots: ROBOTS_PRIVATE,
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
