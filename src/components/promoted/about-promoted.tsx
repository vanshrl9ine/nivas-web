"use client";

import { Info } from "lucide-react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

import { PROMOTED_EXPLANATION } from "./promoted-chip";

/**
 * "About promoted listings" (PL-4): a keyboard-reachable explanation, shown
 * once per block of promoted cards (the chip itself sits inside a link and
 * can't hold a button).
 */
export function AboutPromotedListings({ className }: { className?: string }) {
  return (
    <Popover>
      <PopoverTrigger
        className={`inline-flex min-h-11 items-center gap-1 text-xs text-muted-foreground underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${className ?? ""}`}
      >
        <Info className="size-3.5" aria-hidden />
        About promoted listings
      </PopoverTrigger>
      <PopoverContent className="max-w-xs text-sm">{PROMOTED_EXPLANATION}</PopoverContent>
    </Popover>
  );
}
