import Image from "next/image";
import type { ReactNode } from "react";
import {
  Bath,
  Bed,
  ImageOff,
  MapPin,
  Maximize,
  Navigation,
} from "lucide-react";

import { summaryParams } from "@/components/listing/island-props";
import { TrackedLink } from "@/components/listing/tracked-link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  formatArea,
  formatBedrooms,
  formatNumber,
  formatPriceFor,
  humanise,
} from "@/lib/format";
import type { PropertySummary } from "@/lib/api/types";
import type { ItemListName } from "@/lib/analytics";
import {
  bundledImageEnv,
  isOptimisableImage,
  publicImageUrl,
} from "@/lib/seo/images";
import { summaryHeadline } from "@/lib/seo/listing-text";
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
 * The pre-round-2 client form (`property`, `onSelect`, `promoted`, with view
 * counts and a "Verified" badge) is gone: every caller uses `summary` (DEC-05).
 */
export interface PropertyCardProps {
  /** Any card summary; with `ref`/`slug` the link is the canonical listing URL. */
  summary: PropertySummary & ListingPathInput;
  /** Zero-based position in the list (GA `index`). */
  position: number;
  /**
   * GA `item_list_name`, e.g. "search_results", "similar_homes", "landing_results".
   */
  listName: ItemListName;
  /** Rendered next to the price; the promoted chip slot. */
  label?: ReactNode;
  /** The cover is the page's LCP candidate: load it eagerly at high priority. */
  priority?: boolean;
  /**
   * Report `select_item` when the card is followed (default). fe2's
   * `PromotedSlot` passes false: it reports the promotion click itself, and a
   * second `select_item` would double-count the card in list reports.
   */
  trackSelect?: boolean;
}

export function PropertyCard(props: PropertyCardProps) {
  const {
    summary,
    position,
    listName,
    label,
    priority = false,
    trackSelect = true,
  } = props;
  return (
    <Card className="overflow-hidden py-0 transition-shadow hover:shadow-md">
      <TrackedLink
        href={listingPath(summary)}
        params={summaryParams(summary)}
        listName={listName}
        position={position}
        track={trackSelect}
        className="block"
      >
        <Cover
          property={summary}
          priority={priority}
          alt={cardHeadline(summary)}
        />
        <CardContent className="space-y-3 p-4">
          <PriceRow property={summary} label={label} />
          <Details property={summary} heading={cardHeadline(summary)} />
          {summary.publishedAt && (
            <div className="border-t pt-2 text-xs text-muted-foreground">
              {publishedLabel(summary.publishedAt)}
            </div>
          )}
        </CardContent>
      </TrackedLink>
    </Card>
  );
}

const PUBLISHED_DATE = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeZone: "Asia/Kolkata",
});

/**
 * "Listed 1 Dec 2026": an absolute date in India time, so the server's render
 * and a client re-render (inside fe2's `PromotedSlot`) print the same text
 * whatever the clock or zone. A relative "3 hours ago" differed between an
 * ISR copy and hydration (wave-1 review W1-FE1-5).
 */
export function publishedLabel(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? ""
    : `Listed ${PUBLISHED_DATE.format(date)}`;
}

/** Grid columns: 1 below 640 px, 2 to 1024 px, then 3 (4 on wide rails, served the 3-column size). */
const CARD_SIZES = "(min-width: 1024px) 400px, (min-width: 640px) 50vw, 100vw";

function Cover({
  property,
  priority,
  alt,
}: {
  property: PropertySummary;
  priority: boolean;
  /** Generated from fields; never the seller's free-text title. */
  alt: string;
}) {
  // No seller-written query or fragment on a pasted photo URL (W2-GATE-7).
  const cover = publicImageUrl(property.coverImageUrl);
  return (
    <div className="relative aspect-[4/3] bg-muted">
      {cover ? (
        <Image
          src={cover}
          alt={alt}
          fill
          sizes={CARD_SIZES}
          quality={60}
          className="object-cover"
          preload={priority}
          unoptimized={!isOptimisableImage(cover, bundledImageEnv())}
        />
      ) : (
        <div className="flex size-full items-center justify-center text-muted-foreground">
          <ImageOff className="size-8" />
        </div>
      )}

      <div className="absolute left-2 top-2 flex gap-1.5">
        <Badge variant="secondary" className="backdrop-blur">
          {property.listingType === "RENT" ? "Rent" : "Sale"}
        </Badge>
      </div>

      {/* Only present when the search supplied a point and sorted by distance. */}
      {property.distanceKm != null && (
        <Badge
          variant="secondary"
          className="absolute right-2 top-2 gap-1 backdrop-blur"
        >
          <Navigation className="size-3" />
          {property.distanceKm} km
        </Badge>
      )}
    </div>
  );
}

function PriceRow({
  property,
  label,
}: {
  property: PropertySummary;
  label?: ReactNode;
}) {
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

/**
 * "2 BHK Apartment for Rent in Koramangala, Bengaluru": the card heading and
 * image alt on server-rendered lists. The seller's title is free text that can
 * carry a phone number, so it never reaches public HTML (§3.2).
 */
export function cardHeadline(property: PropertySummary): string {
  return summaryHeadline(property);
}

function Details({
  property,
  heading,
}: {
  property: PropertySummary;
  heading: string;
}) {
  return (
    <>
      <h3 className="line-clamp-2 text-sm font-medium leading-snug">
        {heading}
      </h3>

      <div className="flex items-center gap-1 text-xs text-muted-foreground">
        <MapPin className="size-3 shrink-0" />
        <span className="truncate">
          {[property.localityName, humanise(property.city)]
            .filter(Boolean)
            .join(", ")}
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
