import { LegalPage, legalMetadata } from "@/components/legal/legal-page";
import { REFUNDS } from "@/lib/legal/documents";

export const metadata = legalMetadata(REFUNDS);

export default function Page() {
  return <LegalPage doc={REFUNDS} />;
}
