import Link from "next/link";

import { LegalPage, legalMetadata } from "@/components/legal/legal-page";
import { SAFETY } from "@/lib/safety";

export const metadata = legalMetadata(SAFETY);

export default function SafetyPage() {
  return (
    <LegalPage doc={SAFETY} draft={false}>
      <p className="mt-10 text-sm text-muted-foreground">
        See also our{" "}
        <Link href="/listing-policy" className="underline underline-offset-4">
          listing policy
        </Link>{" "}
        and{" "}
        <Link href="/grievance" className="underline underline-offset-4">
          grievance redressal
        </Link>
        .
      </p>
    </LegalPage>
  );
}
