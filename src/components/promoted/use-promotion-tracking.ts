"use client";

import { useCallback, useEffect, useRef } from "react";

import type { PromotedServeItem } from "@/lib/api/types-seo";
import { recordClick, recordImpression } from "@/lib/placements/tracking";
import { ViewabilityTimer } from "@/lib/placements/viewability";

export interface PromotionTracking {
  /** Attach to the slot's outer element: impressions are measured on it. */
  ref: (element: Element | null) => void;
  /** Call from the card's click handler, before navigation. */
  onClick: () => void;
}

const THRESHOLDS = [0, 0.25, 0.5, 0.75, 1];

/**
 * Counts one promoted slot (FE2-05): an impression once it has been at least
 * 50 % visible for 1 s while the page is visible, at most once per page view,
 * and the click. Each sends GA `view_promotion` / `select_promotion` (PL-8)
 * and the server beacon (§3.11, PL-9); a click also keeps the token for lead
 * attribution (`takePromotionToken`).
 *
 * `position` is the slot's 1-based place among the promoted cards rendered.
 * Without IntersectionObserver nothing is counted (never over-count).
 */
export function usePromotionTracking(item: PromotedServeItem, position: number): PromotionTracking {
  const latest = useRef({ item, position });
  useEffect(() => {
    latest.current = { item, position };
  }, [item, position]);

  const cleanup = useRef<(() => void) | null>(null);
  useEffect(() => () => cleanup.current?.(), []);

  const token = item.impressionToken;
  const ref = useCallback(
    (element: Element | null) => {
      cleanup.current?.();
      cleanup.current = null;
      if (!element || !token || typeof IntersectionObserver === "undefined") return;

      const timer = new ViewabilityTimer(() =>
        recordImpression(latest.current.item, latest.current.position),
      );
      const observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries)
            timer.update(entry.isIntersecting ? entry.intersectionRatio : 0);
        },
        { threshold: THRESHOLDS },
      );
      const onVisibility = () => timer.setPageVisible(document.visibilityState !== "hidden");
      onVisibility();
      document.addEventListener("visibilitychange", onVisibility);
      observer.observe(element);

      cleanup.current = () => {
        observer.disconnect();
        document.removeEventListener("visibilitychange", onVisibility);
        timer.dispose();
      };
    },
    [token],
  );

  const onClick = useCallback(() => {
    recordClick(latest.current.item, latest.current.position);
  }, []);

  return { ref, onClick };
}
