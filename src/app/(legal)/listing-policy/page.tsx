import { LegalPage, legalMetadata } from "@/components/legal/legal-page";
import { LISTING_POLICY } from "@/lib/legal/documents";

export const metadata = legalMetadata(LISTING_POLICY);

export default function Page() {
  return <LegalPage doc={LISTING_POLICY} />;
}
