import { connection } from "next/server";

import { LegalPage, legalMetadata } from "@/components/legal/legal-page";
import { awaitsApproval } from "@/lib/legal/approval";
import { LISTING_POLICY } from "@/lib/legal/documents";

export const metadata = legalMetadata(LISTING_POLICY);

/** Rendered per request: counsel's approval is runtime config (DEC-09). */
export default async function Page() {
  await connection();
  return <LegalPage doc={LISTING_POLICY} draft={awaitsApproval(LISTING_POLICY)} />;
}
