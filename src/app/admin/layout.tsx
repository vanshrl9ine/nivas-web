import type { Metadata } from "next";

import { ROBOTS_PRIVATE } from "@/lib/seo/metadata";

export const metadata: Metadata = {
  title: "Moderation",
  // Staff only: never indexed, never in GA (F-25).
  robots: ROBOTS_PRIVATE,
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
