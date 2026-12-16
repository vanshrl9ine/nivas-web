import type { Metadata } from "next";

import { ROBOTS_PRIVATE } from "@/lib/seo/metadata";

export const metadata: Metadata = {
  title: "Reset your password",
  // Private: never indexed, links not followed (FE2-02, tech-design §3.3).
  robots: ROBOTS_PRIVATE,
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
