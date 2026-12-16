"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { track, type ListingParams } from "@/lib/analytics";

/**
 * A link to a listing that reports `select_item` when followed. The client
 * part of a card, so `PropertyCard` itself stays a server component. It takes
 * the GA params, built on the server, not the card summary: only those few
 * fields reach the RSC payload (wave-0 review S-3).
 */
export function TrackedLink({
  href,
  params,
  listName,
  position,
  className,
  children,
}: {
  href: string;
  params: ListingParams;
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
        track("select_item", { ...params, item_list_name: listName, index: position })
      }
    >
      {children}
    </Link>
  );
}
