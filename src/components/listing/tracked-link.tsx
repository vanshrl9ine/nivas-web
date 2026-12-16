"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { listingParams, track } from "@/lib/analytics";
import type { PropertySummary } from "@/lib/api/types";

/**
 * A link to a listing that reports `select_item` when followed. The client
 * part of a card, so `PropertyCard` itself stays a server component.
 */
export function TrackedLink({
  href,
  listing,
  listName,
  position,
  className,
  children,
}: {
  href: string;
  listing: PropertySummary;
  /** GA `item_list_name`, e.g. "search_results", "similar_homes". */
  listName: string;
  /** Zero-based position in the list, as GA's `index`. */
  position: number;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className={className}
      onClick={() =>
        track("select_item", { ...listingParams(listing), item_list_name: listName, index: position })
      }
    >
      {children}
    </Link>
  );
}
