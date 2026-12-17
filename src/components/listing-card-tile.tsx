import Link from "next/link";
import { Bed, ImageOff, MapPin } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import type { ListingCard } from "@/lib/api/types";
import { formatBedrooms, formatPrice, formatPriceFor, humanise } from "@/lib/format";
import { generatedHeadline } from "@/lib/listing-headline";
import { listingPath, type ListingPathInput } from "@/lib/seo/urls";
import { cn } from "@/lib/utils";

/**
 * A listing from the shortlist or recently-viewed trail.
 *
 * Unlike a search result, it may be off the market — and that stays visible,
 * greyed out, rather than the listing silently vanishing: "the flat I saved has
 * been rented" is an answer, a missing card looks like a bug. One the service
 * has no snapshot of yet arrives as an id alone.
 */
export function ListingCardTile({
  listing,
  children,
}: {
  /** A card; with `ref`/`slug` (once the API sends them) the link is the canonical URL. */
  listing: ListingCard & ListingPathInput;
  /** Actions shown under the card, e.g. remove. */
  children?: React.ReactNode;
}) {
  const known = listing.title !== null;
  // Built from fields, never the seller's free-text title (W2-GATE-5).
  const headline = generatedHeadline(listing);
  const priceLabel =
    listing.listingType !== null
      ? formatPriceFor(listing.price, listing.listingType)
      : formatPrice(listing.price);

  const body = (
    <>
      <div className="relative aspect-[4/3] bg-muted">
        {listing.coverImageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={listing.coverImageUrl}
            alt={known ? headline : ""}
            // A gone home is dimmed by its photo only, so the text keeps full contrast.
            className={cn("size-full object-cover", !listing.available && "opacity-60 grayscale")}
            loading="lazy"
          />
        ) : (
          <div className="flex size-full items-center justify-center text-muted-foreground">
            <ImageOff className="size-8" />
          </div>
        )}
        {!listing.available && (
          <Badge variant="secondary" className="absolute left-2 top-2">
            {listing.status ? `No longer available · ${humanise(listing.status)}` : "Not available"}
          </Badge>
        )}
        {listing.available && listing.priceDropPercent != null && listing.priceDropPercent > 0 && (
          <Badge className="absolute left-2 top-2 bg-emerald-600 text-white hover:bg-emerald-600">
            Price down {listing.priceDropPercent}%
          </Badge>
        )}
      </div>
      <CardContent className="space-y-2 p-4">
        {known ? (
          <>
            <div className="text-lg font-semibold">{priceLabel}</div>
            <h3 className="line-clamp-2 text-sm font-medium leading-snug">{headline}</h3>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span className="flex items-center gap-1">
                <MapPin className="size-3" />
                {[listing.localityName, humanise(listing.city)].filter(Boolean).join(", ")}
              </span>
              {listing.bedrooms != null && (
                <span className="flex items-center gap-1">
                  <Bed className="size-3" />
                  {formatBedrooms(listing.bedrooms)}
                </span>
              )}
            </div>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Details not available yet.</p>
        )}
      </CardContent>
    </>
  );

  return (
    <Card className="overflow-hidden py-0">
      {/* Only a live listing has a public page to go to; the rest would 404. */}
      {listing.available ? (
        <Link
          href={listingPath(listing)}
          className="block transition-shadow hover:shadow-md"
        >
          {body}
        </Link>
      ) : (
        body
      )}
      {children && <div className="border-t px-4 py-2">{children}</div>}
    </Card>
  );
}
