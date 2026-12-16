"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ImageOff, MapPin } from "lucide-react";

import { cardHeadline, PropertyCard } from "@/components/property-card";
import type { PromotedServeItem } from "@/lib/api/types-seo";
import type { ItemListName } from "@/lib/analytics";
import {
  formatArea,
  formatBedrooms,
  formatPriceFor,
  humanise,
} from "@/lib/format";
import { listingPath } from "@/lib/seo/urls";

import { PromotedChip } from "./promoted-chip";
import { promotionAllowedOn } from "./promotion-allowed";
import { usePromotionTracking } from "./use-promotion-tracking";

export type PromotedSlotVariant = "card" | "spotlight" | "rail" | "alert";

export interface PromotedSlotProps {
  /** One item from the serve API (§3.10), or a home-page item's promotion with its listing. */
  item: PromotedServeItem;
  /** 1-based place among the promoted cards on the page. */
  position: number;
  /** The list this slot sits in, for analytics ("search_results", "similar_homes", ...). */
  listName: ItemListName;
  /**
   * card: a property card with the chip; spotlight: the sidebar card; rail:
   * similar homes; alert: the compact sponsored row in an in-app alert (F-07).
   */
  variant?: PromotedSlotVariant;
}

/** "2 BHK apartment", "Studio", "Plot": what the home is, for the accessible name. */
function homeKind(item: PromotedServeItem): string {
  const { bedrooms, propertyType } = item.listing;
  const type = humanise(propertyType).toLowerCase();
  if (propertyType === "STUDIO") return "Studio apartment";
  if (bedrooms && bedrooms > 0) return `${formatBedrooms(bedrooms)} ${type}`;
  return humanise(propertyType);
}

/**
 * The client half of `PromotedSlot` (promoted-slot.tsx), which whitelists the
 * item before it gets here. Import `PromotedSlot`, not this.
 */
export function PromotedSlotView({
  item,
  position,
  listName,
  variant = "card",
}: PromotedSlotProps) {
  const pathname = usePathname();
  const { ref: slotRef, onClick: onSlotClick } = usePromotionTracking(
    item,
    position,
  );
  if (
    !item?.listing?.id ||
    !item.impressionToken ||
    !promotionAllowedOn(pathname)
  )
    return null;

  if (variant === "spotlight")
    return (
      <Spotlight item={item} slotRef={slotRef} onSlotClick={onSlotClick} />
    );
  if (variant === "alert")
    return (
      <AlertSponsor item={item} slotRef={slotRef} onSlotClick={onSlotClick} />
    );

  return (
    <div
      ref={slotRef}
      onClickCapture={onSlotClick}
      onAuxClick={(event) => event.button === 1 && onSlotClick()}
      data-promoted-slot={item.creativeSlot}
      data-variant={variant}
    >
      <PropertyCard
        summary={item.listing}
        position={position - 1}
        listName={listName}
        label={<PromotedChip />}
        // The click is reported as select_promotion only; a select_item too
        // would count the paid card twice in list reports (W1-FE2-4).
        trackSelect={false}
      />
    </div>
  );
}

function Spotlight({
  item,
  slotRef,
  onSlotClick,
}: {
  item: PromotedServeItem;
  slotRef: (element: Element | null) => void;
  onSlotClick: () => void;
}) {
  const listing = item.listing;
  const where = listing.localityName ?? listing.city ?? "";
  const label = `Promoted: ${homeKind(item)}${where ? ` in ${where}` : ""}`;
  const facts = [
    listing.bedrooms != null && listing.propertyType !== "PLOT"
      ? formatBedrooms(listing.bedrooms)
      : null,
    humanise(listing.propertyType),
    listing.areaSqft ? formatArea(listing.areaSqft) : null,
    listing.furnishing ? humanise(listing.furnishing) : null,
  ].filter(Boolean);

  return (
    <aside
      ref={slotRef}
      aria-label={label}
      data-promoted-slot={item.creativeSlot}
      data-variant="spotlight"
      className="overflow-hidden rounded-xl border bg-card"
    >
      <Link
        href={listingPath(listing)}
        onClick={onSlotClick}
        onAuxClick={(event) => event.button === 1 && onSlotClick()}
        aria-label={label}
        className="block focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <div className="relative aspect-[4/3] bg-muted">
          {listing.coverImageUrl ? (
            // Plain <img> like the property card until FE1-09 configures next/image.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={listing.coverImageUrl}
              alt=""
              className="size-full object-cover"
              loading="lazy"
            />
          ) : (
            <div className="flex size-full items-center justify-center text-muted-foreground">
              <ImageOff className="size-8" aria-hidden />
            </div>
          )}
        </div>
        <div className="space-y-2 p-4">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-lg font-semibold">
              {formatPriceFor(listing.price, listing.listingType)}
            </span>
            <PromotedChip />
          </div>
          <p className="text-sm text-muted-foreground">{facts.join(" · ")}</p>
          {where && (
            <p className="flex items-center gap-1 text-sm text-muted-foreground">
              <MapPin className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">{where}</span>
            </p>
          )}
          <span className="mt-2 inline-flex h-11 w-full items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground">
            View home
          </span>
        </div>
      </Link>
    </aside>
  );
}

/** The sponsored home under an in-app alert: thumbnail, price, chip, what and where. */
function AlertSponsor({
  item,
  slotRef,
  onSlotClick,
}: {
  item: PromotedServeItem;
  slotRef: (element: Element | null) => void;
  onSlotClick: () => void;
}) {
  const listing = item.listing;
  const where = listing.localityName ?? listing.city ?? "";
  const label = `Promoted: ${homeKind(item)}${where ? ` in ${where}` : ""}`;
  return (
    <div
      ref={slotRef}
      data-promoted-slot={item.creativeSlot}
      data-variant="alert"
      className="rounded-md border bg-card"
    >
      <Link
        href={listingPath(listing)}
        onClick={onSlotClick}
        onAuxClick={(event) => event.button === 1 && onSlotClick()}
        aria-label={label}
        className="flex gap-3 p-2 hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <div className="relative h-16 w-20 shrink-0 overflow-hidden rounded bg-muted">
          {listing.coverImageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={listing.coverImageUrl}
              alt=""
              className="size-full object-cover"
              loading="lazy"
            />
          ) : (
            <div className="flex size-full items-center justify-center text-muted-foreground">
              <ImageOff className="size-5" aria-hidden />
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold">
              {formatPriceFor(listing.price, listing.listingType)}
            </span>
            <PromotedChip />
          </div>
          {/* The generated headline, never the seller's title (W1-FE2-1). */}
          <p className="line-clamp-1 text-sm">{cardHeadline(listing)}</p>
          {where && (
            <p className="truncate text-xs text-muted-foreground">{where}</p>
          )}
        </div>
      </Link>
    </div>
  );
}
