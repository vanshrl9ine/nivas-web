import { LegalPage, legalMetadata } from "@/components/legal/legal-page";
import { CONTACT } from "@/lib/legal/documents";

export const metadata = legalMetadata(CONTACT);

export default function Page() {
  return <LegalPage doc={CONTACT} />;
}
