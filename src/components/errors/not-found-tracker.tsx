"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

import { track } from "@/lib/analytics";
import { notFoundPathType } from "@/lib/errors/path-type";

/**
 * Reports `not_found_view` once per 404 page view, with the kind of URL that
 * missed (never the URL itself, which may carry anything a visitor typed).
 */
export function NotFoundTracker() {
  const pathname = usePathname();
  useEffect(() => {
    track("not_found_view", { path_type: notFoundPathType(pathname ?? "") });
  }, [pathname]);
  return null;
}
