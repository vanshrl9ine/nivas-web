import Link from "next/link";
import type { ReactNode } from "react";
import { BadgeCheck, Bath, Bed, Eye, ImageOff, MapPin, Maximize, Navigation } from "lucide-react";

import { summaryParams } from "@/components/listing/island-props";
import { TrackedLink } from "@/components/listing/tracked-link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  formatArea,
  formatBedrooms,
  formatNumber,
  formatPriceFor,
  formatRelative,
  humanise,
} from "@/lib/format";
import type { PropertySummary } from "@/lib/api/types";
import { listingPath, type ListingPathInput } from "@/lib/seo/urls";

/**
 * The listing card (backlog §1.4 contract):
 *
 *   <PropertyCard summary position listName label? priority? />
 *
 * Server-safe: no hooks and no handlers of its own; the link that reports
 * `select_item` is a small client island. `label` renders next to the price;
 * fe2's `PromotedSlot` passes its "Promoted" chip there (PL-4).
 *
 * The older client-side form (`property`, `onSelect`, `promoted`) still works
 * so pages that have not moved yet keep compiling and behave as before; it is
 * removed once every caller uses `summary`.
 */
export interface PropertyCardProps {
  /** Any card summary; with `ref`/`slug` the link is the canonical listing URL. */
  summary: PropertySummary & ListingPathInput;
  /** Zero-based position in the list (GA `index`). */
  position: number;
  /** GA `item_list_name`, e.g. "search_results", "similar_homes", "landing". */
  listName: string;
  /** Rendered next to the price; the promoted chip slot. */
  label?: ReactNode;
  /** The cover is the page's LCP candidate: load it eagerly at high priority. */
  priority?: boolean;
}

/** @deprecated The pre-round-2 client form; use `summary`, `position` and `listName`. */
export interface LegacyPropertyCardProps {
  property: PropertySummary;
  /** Called when the card is opened; lists use it to report which one. */
  onSelect?: () => void;
  /** A paid placement: labelled so seekers can tell it from organic results. */
  promoted?: boolean;
}

export function PropertyCard(props: PropertyCardProps | LegacyPropertyCardProps) {
  if ("property" in props) return <LegacyPropertyCard {...props} />;

  const { summary, position, listName, label, priority = false } = props;
  return (
    <Card className="overflow-hidden py-0 transition-shadow hover:shadow-md">
      <TrackedLink
        href={listingPath(summary)}
        params={summaryParams(summary)}
        listName={listName}
        position={position}
        className="block"
      >
        <Cover property={summary} priority={priority} />
        <CardContent className="space-y-3 p-4">
          <PriceRow property={summary} label={label} />
          <Details property={summary} />
          <div className="border-t pt-2 text-xs text-muted-foreground">
            {formatRelative(summary.publishedAt)}
          </div>
        </CardContent>
      </TrackedLink>
    </Card>
  );
}

function LegacyPropertyCard({ property, onSelect, promoted = false }: LegacyPropertyCardProps) {
  return (
    <Card className="overflow-hidden py-0 transition-shadow hover:shadow-md">
      <Link href={`/properties/${property.id}`} className="block" onClick={onSelect}>
        <Cover property={property} priority={false} promoted={promoted} showVerified />
        <CardContent className="space-y-3 p-4">
          <PriceRow property={property} />
          <Details property={property} />
          <div className="flex items-center justify-between border-t pt-2 text-xs text-muted-foreground">
            <span>{formatRelative(property.publishedAt)}</span>
            <span className="flex items-center gap-1" title="Views">
              <Eye className="size-3" aria-hidden />
              {formatNumber(property.viewCount ?? 0)}{" "}
              {(property.viewCount ?? 0) === 1 ? "view" : "views"}
            </span>
          </div>
        </CardContent>
      </Link>
    </Card>
  );
}

function Cover({
  property,
  priority,
  promoted = false,
  showVerified = false,
}: {
  property: PropertySummary;
  priority: boolean;
  promoted?: boolean;
  showVerified?: boolean;
}) {
  return (
    <div className="relative aspect-[4/3] bg-muted">
      {property.coverImageUrl ? (
        // Plain <img> until FE1-09 configures next/image for the image hosts.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={property.coverImageUrl}
          alt={property.title}
          className="size-full object-cover"
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : undefined}
        />
      ) : (
        <div className="flex size-full items-center justify-center text-muted-foreground">
          <ImageOff className="size-8" />
        </div>
      )}

      <div className="absolute left-2 top-2 flex gap-1.5">
        {promoted && <Badge className="bg-amber-500 text-white hover:bg-amber-500">Promoted</Badge>}
        <Badge variant="secondary" className="backdrop-blur">
          {property.listingType === "RENT" ? "Rent" : "Sale"}
        </Badge>
        {showVerified && property.verified && (
          <Badge className="gap-1 bg-emerald-600 text-white hover:bg-emerald-600">
            <BadgeCheck className="size-3" />
            Verified
          </Badge>
        )}
      </div>

      {/* Only present when the search supplied a point and sorted by distance. */}
      {property.distanceKm != null && (
        <Badge variant="secondary" className="absolute right-2 top-2 gap-1 backdrop-blur">
          <Navigation className="size-3" />
          {property.distanceKm} km
        </Badge>
      )}
    </div>
  );
}

function PriceRow({ property, label }: { property: PropertySummary; label?: ReactNode }) {
  const price = (
    <span className="text-lg font-semibold">
      {formatPriceFor(property.price, property.listingType)}
    </span>
  );
  return (
    <div className="flex items-baseline justify-between gap-2">
      {label ? (
        <span className="flex items-baseline gap-2">
          {price}
          {label}
        </span>
      ) : (
        price
      )}
      {property.pricePerSqft && (
        <span className="text-xs text-muted-foreground">
          ₹{formatNumber(Math.round(property.pricePerSqft))}/sq.ft
        </span>
      )}
    </div>
  );
}

function Details({ property }: { property: PropertySummary }) {
  return (
    <>
      <h3 className="line-clamp-2 text-sm font-medium leading-snug">{property.title}</h3>

      <div className="flex items-center gap-1 text-xs text-muted-foreground">
        <MapPin className="size-3 shrink-0" />
        <span className="truncate">
          {[property.localityName, humanise(property.city)].filter(Boolean).join(", ")}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {property.bedrooms != null && (
          <span className="flex items-center gap-1">
            <Bed className="size-3" />
            {formatBedrooms(property.bedrooms)}
          </span>
        )}
        {property.bathrooms != null && (
          <span className="flex items-center gap-1">
            <Bath className="size-3" aria-hidden />
            {property.bathrooms} bath{property.bathrooms === 1 ? "" : "s"}
          </span>
        )}
        {property.areaSqft && (
          <span className="flex items-center gap-1">
            <Maximize className="size-3" />
            {formatArea(property.areaSqft)}
          </span>
        )}
      </div>
    </>
  );
}

export function PropertyCardSkeleton() {
  return (
    <Card className="overflow-hidden py-0">
      <div className="aspect-[4/3] animate-pulse bg-muted" />
      <CardContent className="space-y-3 p-4">
        <div className="h-5 w-24 animate-pulse rounded bg-muted" />
        <div className="h-4 w-full animate-pulse rounded bg-muted" />
        <div className="h-3 w-32 animate-pulse rounded bg-muted" />
        <div className="h-3 w-40 animate-pulse rounded bg-muted" />
      </CardContent>
    </Card>
  );
}
