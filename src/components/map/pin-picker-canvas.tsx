"use client";

import "leaflet/dist/leaflet.css";

import { useEffect, useRef, useState, type RefObject } from "react";
import type * as Leaflet from "leaflet";

import { mapAttribution } from "@/lib/map-tiles";

import { INDIA_VIEW } from "./map-query";
import { nudgeOffset, pinLabel, roundCoordinate } from "./pin-keys";
import type { PinPickerProps, PinValue } from "./pin-picker";

/** Close enough to see the building once there is a point. */
const PIN_ZOOM = 16;

const PIN_ICON = "!border-0 !bg-transparent";
const PIN_DOT =
  "block size-6 -translate-x-1/2 -translate-y-full rounded-full rounded-br-none rotate-45 border-2 border-white bg-red-600 shadow-md";

/**
 * The Leaflet map behind `PinPicker`. Loaded only when a tile server is set.
 * Click the map to place the pin, drag it, or focus it and use the arrows.
 */
export default function PinPickerCanvas({
  value,
  onChange,
  tilesUrl,
}: PinPickerProps & { tilesUrl: string }) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<Leaflet.Map | null>(null);
  const leafletRef = useRef<typeof Leaflet | null>(null);
  const markerRef = useRef<Leaflet.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  const valueRef = useRef(value);
  useEffect(() => {
    onChangeRef.current = onChange;
    valueRef.current = value;
  });

  const [ready, setReady] = useState(false);

  // Create the map once.
  useEffect(() => {
    let cancelled = false;
    let created: Leaflet.Map | null = null;
    void import("leaflet").then((module) => {
      if (cancelled || !container.current) return;
      const L = (module as { default?: typeof Leaflet }).default ?? (module as typeof Leaflet);
      leafletRef.current = L;
      const start = valueRef.current;
      created = L.map(container.current, {
        center: start
          ? [start.latitude, start.longitude]
          : [INDIA_VIEW.center.lat, INDIA_VIEW.center.lon],
        zoom: start ? PIN_ZOOM : INDIA_VIEW.zoom,
      });
      L.tileLayer(tilesUrl, { attribution: mapAttribution(), maxZoom: 19 }).addTo(created);
      created.on("click", (event: Leaflet.LeafletMouseEvent) => emit(onChangeRef, event.latlng));
      mapRef.current = created;
      setReady(true);
    });
    return () => {
      cancelled = true;
      created?.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, [tilesUrl]);

  // Follow the value: a click, a drag, a chosen locality or typed coordinates.
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!ready || !L || !map) return;
    placeMarker(L, map, markerRef, value, onChangeRef);
  }, [ready, value]);

  return (
    <div className="space-y-1">
      <div
        ref={container}
        className="h-72 w-full overflow-hidden rounded-md border"
        role="application"
        aria-label="Map for placing the listing's pin. Click to place it."
        data-pin-picker
      />
      <p className="text-xs text-muted-foreground" aria-live="polite" data-pin-value>
        {value
          ? `Pin at ${value.latitude.toFixed(5)}, ${value.longitude.toFixed(5)}`
          : "No pin yet. Click the map to place one."}
      </p>
    </div>
  );
}

function emit(onChange: RefObject<(value: PinValue) => void>, latlng: Leaflet.LatLng) {
  onChange.current({
    latitude: roundCoordinate(latlng.lat),
    longitude: roundCoordinate(latlng.lng),
  });
}

function placeMarker(
  L: typeof Leaflet,
  map: Leaflet.Map,
  markerRef: RefObject<Leaflet.Marker | null>,
  point: PinValue | null,
  onChange: RefObject<(value: PinValue) => void>,
) {
  if (!point) {
    markerRef.current?.remove();
    markerRef.current = null;
    return;
  }
  const at: [number, number] = [point.latitude, point.longitude];
  let marker = markerRef.current;
  if (!marker) {
    const created = L.marker(at, {
      draggable: true,
      keyboard: true,
      autoPan: true,
      icon: L.divIcon({ className: PIN_ICON, html: `<span class="${PIN_DOT}"></span>` }),
    });
    created.on("dragend", () => emit(onChange, created.getLatLng()));
    created.addTo(map);
    const element = created.getElement();
    element?.setAttribute("role", "button");
    element?.addEventListener("keydown", (event) => {
      const offset = nudgeOffset(event.key, event.shiftKey);
      if (!offset) return;
      // The map pans on arrows too; here they move the pin instead.
      event.preventDefault();
      event.stopPropagation();
      const here = map.latLngToContainerPoint(created.getLatLng());
      emit(onChange, map.containerPointToLatLng(L.point(here.x + offset[0], here.y + offset[1])));
    });
    markerRef.current = created;
    marker = created;
    if (map.getZoom() < PIN_ZOOM) map.setView(at, PIN_ZOOM);
  } else {
    const current = marker.getLatLng();
    if (current.lat !== point.latitude || current.lng !== point.longitude) {
      marker.setLatLng(at);
      if (!map.getBounds().contains(at)) map.panTo(at);
    }
  }
  marker.getElement()?.setAttribute("aria-label", pinLabel(point));
}
