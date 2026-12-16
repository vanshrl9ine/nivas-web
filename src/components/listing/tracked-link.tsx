"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { track, type ItemListName, type ListingParams } from "@/lib/analytics";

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
  track: report = true,
  className,
  children,
}: {
  href: string;
  params: ListingParams;
  /** GA `item_list_name`, e.g. "search_results", "similar_homes". */
  listName: ItemListName;
  /** Zero-based position in the list, as GA's `index`. */
  position: number;
  /** False: a plain link that reports nothing (the promoted card reports its own click). */
  track?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className={className}
      onClick={
        report
          ? () =>
              track("select_item", {
                ...params,
                item_list_name: listName,
                index: position,
              })
          : undefined
      }
    >
      {children}
    </Link>
  );
}
