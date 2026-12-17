"use client";

import dynamic from "next/dynamic";

import { mapTilesUrl } from "@/lib/map-tiles";

/**
 * Optional map pin for a listing's location (F-14): click to place, drag, or
 * focus the pin and nudge it with the arrow keys. Renders nothing, and
 * requests nothing, without NEXT_PUBLIC_MAP_TILES_URL.
 *
 * Contract (backlog §1.4), mounted in the listing form (FE2-17).
 */
export interface PinValue {
  latitude: number;
  longitude: number;
}

export interface PinPickerProps {
  /** Null: no pin placed yet. */
  value: PinValue | null;
  onChange: (value: PinValue) => void;
}

// Leaflet touches `window` and brings its own CSS: loaded in the browser, on demand.
const PinPickerCanvas = dynamic(() => import("./pin-picker-canvas"), {
  ssr: false,
  loading: () => <div className="h-72 w-full animate-pulse rounded-md bg-muted" aria-hidden />,
});

export function PinPicker({ value, onChange }: PinPickerProps) {
  const tilesUrl = mapTilesUrl();
  if (!tilesUrl) return null;
  return <PinPickerCanvas value={value} onChange={onChange} tilesUrl={tilesUrl} />;
}
