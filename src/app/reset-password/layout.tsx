import type { Metadata } from "next";

import { ROBOTS_PRIVATE } from "@/lib/seo/metadata";

export const metadata: Metadata = {
  title: "Reset your password",
  // Private: never indexed, links not followed (FE2-02, tech-design §3.3).
  robots: ROBOTS_PRIVATE,
  // The reset token is in the query string: no link, image or script on this
  // page may pass the URL on as a referrer (B3-W1-7).
  referrer: "no-referrer",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
