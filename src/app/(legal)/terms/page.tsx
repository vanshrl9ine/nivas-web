import { LegalPage, legalMetadata } from "@/components/legal/legal-page";
import { TERMS } from "@/lib/legal/documents";

export const metadata = legalMetadata(TERMS);

export default function Page() {
  return <LegalPage doc={TERMS} />;
}
