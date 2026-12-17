import { LegalPage, legalMetadata } from "@/components/legal/legal-page";
import { ABOUT } from "@/lib/legal/documents";

export const metadata = legalMetadata(ABOUT);

export default function Page() {
  return <LegalPage doc={ABOUT} />;
}
