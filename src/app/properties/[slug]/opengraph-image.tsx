import { listingCard } from "@/lib/seo/og-data";
import { jpegCard, OG_SIZE, ogNotFound, photoDataUrl } from "@/lib/seo/og-image";

/**
 * The listing's share image (FE1-15): photo (the uploaded 1200×630 derivative,
 * else the cover from an allowed image host, else none), price, type and
 * place, the Nivas mark; JPEG under 300 KB. 404 for a closed or unknown
 * listing. Cached for a day.
 */
// ISR: rendered on first request, then served from cache for a day (GET route
// handlers are dynamic by default in Next 16).
export const dynamic = "force-static";
export const revalidate = 86400;
export function generateStaticParams() {
  return [];
}
export const size = OG_SIZE;
export const contentType = "image/jpeg";
export const alt = "A home listed on Nivas";

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const listing = await listingCard((await params).slug);
  if (!listing) return ogNotFound();
  const { photoUrl, ...text } = listing;
  return jpegCard({ ...text, photo: await photoDataUrl(photoUrl) });
}
