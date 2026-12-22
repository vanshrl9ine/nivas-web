import { connection } from "next/server";

import { LegalPage, legalMetadata } from "@/components/legal/legal-page";
import { awaitsApproval } from "@/lib/legal/approval";
import { COOKIES } from "@/lib/legal/documents";

export const metadata = legalMetadata(COOKIES);

/** Rendered per request: counsel's approval is runtime config (DEC-09). */
export default async function Page() {
  await connection();
  return <LegalPage doc={COOKIES} draft={awaitsApproval(COOKIES)} />;
}
