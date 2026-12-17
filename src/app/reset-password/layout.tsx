import type { Metadata } from "next";
import { connection } from "next/server";

import { ROBOTS_PRIVATE } from "@/lib/seo/metadata";

export const metadata: Metadata = {
  title: "Reset your password",
  // Private: never indexed, links not followed (FE2-02, tech-design §3.3).
  robots: ROBOTS_PRIVATE,
  // The reset token is in the query string: no link, image or script on this
  // page may pass the URL on as a referrer (B3-W1-7).
  referrer: "no-referrer",
};

/**
 * Rendered per request (PM-ADMIN-SEO-01): the page reads its query string
 * (useSearchParams), which on a prerendered page leaves an empty <main> until
 * the browser renders it, so the footer jumps. Per request, the server renders
 * the whole page.
 */
export default async function Layout({ children }: { children: React.ReactNode }) {
  await connection();
  return children;
}
