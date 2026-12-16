"use client";

import { useEffect, useRef, type ReactNode } from "react";

import { track, type ItemListName, type ListingItem } from "@/lib/analytics";

/**
 * Reports `view_item_list` once, when the list first scrolls into view. The
 * items are built on the server (ids, prices, places only), so the list itself
 * stays server-rendered.
 */
export function ListViewTracker({
  listName,
  items,
  children,
}: {
  listName: ItemListName;
  items: ListingItem[];
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const sent = useRef(false);

  useEffect(() => {
    const element = ref.current;
    if (!element || sent.current || items.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (sent.current || !entries.some((entry) => entry.isIntersecting)) return;
        sent.current = true;
        track("view_item_list", { item_list_name: listName, items });
        observer.disconnect();
      },
      { threshold: 0.3 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [listName, items]);

  return <div ref={ref}>{children}</div>;
}
