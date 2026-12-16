import { LegalPage, legalMetadata } from "@/components/legal/legal-page";
import { COOKIES } from "@/lib/legal/documents";

export const metadata = legalMetadata(COOKIES);

export default function Page() {
  return <LegalPage doc={COOKIES} />;
}
