import { connection } from "next/server";

import { LegalPage, legalMetadata } from "@/components/legal/legal-page";
import { legalConfig } from "@/lib/legal/company";
import { GRIEVANCE } from "@/lib/legal/documents";

export const metadata = legalMetadata(GRIEVANCE);

/** Rendered per request: the company details and mailboxes are runtime config (DEC-112 a). */
export default async function Page() {
  await connection();
  return <LegalPage doc={GRIEVANCE} legal={legalConfig()} />;
}
