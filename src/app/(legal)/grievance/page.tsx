import { LegalPage, legalMetadata } from "@/components/legal/legal-page";
import { GRIEVANCE } from "@/lib/legal/documents";

export const metadata = legalMetadata(GRIEVANCE);

export default function Page() {
  return <LegalPage doc={GRIEVANCE} />;
}
