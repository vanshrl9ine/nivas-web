import type { Metadata } from "next";
import { connection } from "next/server";

import { LeadsPage } from "./leads-view";

export const metadata: Metadata = { title: "Enquiries — Nivas" };

/**
 * Rendered per request, so the `?propertyId=` filter can be left again after
 * the page was opened with it. Same cause as /search: see app/search/page.tsx.
 */
export default async function Page() {
  await connection();
  return <LeadsPage />;
}
