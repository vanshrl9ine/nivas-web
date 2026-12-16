import { cityCard } from "@/lib/seo/og-data";
import { OG_SIZE, ogNotFound, textCard } from "@/lib/seo/og-image";

/** The locality hub's share image (FE1-15): "Homes in Koramangala, Bengaluru · 7 homes for rent and sale". */
// ISR: rendered on first request, then served from cache for a day (GET route
// handlers are dynamic by default in Next 16).
export const dynamic = "force-static";
export const revalidate = 86400;
export function generateStaticParams() {
  return [];
}
export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "Homes to rent and buy on Nivas";

export default async function Image({ params }: { params: Promise<{ city: string; locality: string }> }) {
  const { city, locality } = await params;
  const card = await cityCard(city, locality);
  return card ? textCard(card) : ogNotFound();
}
