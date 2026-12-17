import type { Metadata } from "next";
import { connection } from "next/server";

import { ROBOTS_PRIVATE } from "@/lib/seo/metadata";

export const metadata: Metadata = {
  title: "Compare homes",
  // Personal and unbounded (any set of ids): never indexed, disallowed in robots.txt.
  robots: ROBOTS_PRIVATE,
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
