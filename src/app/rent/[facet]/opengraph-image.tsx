import { landingCard } from "@/lib/seo/og-data";
import { OG_SIZE, ogNotFound, textCard } from "@/lib/seo/og-image";

/** A rent landing's share image (FE1-15): its heading and live count. */
// ISR: rendered on first request, then served from cache for a day (GET route
// handlers are dynamic by default in Next 16).
export const dynamic = "force-static";
export const revalidate = 86400;
export function generateStaticParams() {
  return [];
}
export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "Homes on Nivas";

export default async function Image({ params }: { params: Promise<{ facet: string }> }) {
  const card = await landingCard("rent", (await params).facet);
  return card ? textCard(card) : ogNotFound();
}
