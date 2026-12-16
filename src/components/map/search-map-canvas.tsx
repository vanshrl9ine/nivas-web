"use client";

import "leaflet/dist/leaflet.css";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import { PenLine, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { placesApi, searchApi } from "@/lib/api/endpoints";
import type { MapPin, MapResponse, SearchCriteria } from "@/lib/api/types";
import { listingPath } from "@/lib/seo/urls";

import { mapAttribution } from "@/lib/map-tiles";
import {
  MAX_POLYGON_VERTICES,
  clusterName,
  initialView,
  mapQuery,
  pinName,
  pinText,
  type LatLon,
} from "./map-query";

// Marker looks. Leaflet puts these strings in the page itself; Tailwind finds
// the classes here because it reads this file.
const CLUSTER_ICON = "!border-0 !bg-transparent";
const CLUSTER_LABEL =
  "flex size-10 items-center justify-center rounded-full border-2 border-white bg-teal-700 text-sm font-semibold text-white shadow-md";
const PIN_ICON = "!border-0 !bg-transparent";
const PIN_LABEL =
  "inline-block -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-full border border-white bg-neutral-900 px-2 py-0.5 text-xs font-semibold text-white shadow-md";

/** Waits this long after the map stops moving before asking for its homes. */
const MOVE_SETTLE_MS = 250;

type MapState =
  | { status: "loading" }
  | { status: "ready"; data: MapResponse }
  | { status: "error" };

/**
 * The Leaflet map behind `SearchMap`. Loaded only when a tile server is set,
 * so neither Leaflet nor its CSS reaches a page that can't show a map.
 */
export default function SearchMapCanvas({
  params,
  tilesUrl,
}: {
  params: SearchCriteria;
  tilesUrl: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<Leaflet.Map | null>(null);
  const leafletRef = useRef<typeof Leaflet | null>(null);
  const markersRef = useRef<Leaflet.LayerGroup | null>(null);
  const areaLayerRef = useRef<Leaflet.Layer | null>(null);
  const paramsRef = useRef(params);
  const areaRef = useRef<LatLon[]>([]);
  const drawingRef = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestId = useRef(0);

  const [state, setState] = useState<MapState>({ status: "loading" });
  const [selected, setSelected] = useState<MapPin | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [area, setArea] = useState<LatLon[]>([]);

  // Ask for the homes in view: clusters when zoomed out or there are many, else pins.
  const loadRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    loadRef.current = () => {
      const map = mapRef.current;
      if (!map) return;
      const box = map.getBounds();
      const query = mapQuery(
        paramsRef.current,
        { west: box.getWest(), south: box.getSouth(), east: box.getEast(), north: box.getNorth() },
        map.getZoom(),
        drawingRef.current ? [] : areaRef.current,
      );
      const id = ++requestId.current;
      searchApi
        .map(query)
        .then((data) => {
          if (id === requestId.current) setState({ status: "ready", data });
        })
        .catch(() => {
          if (id === requestId.current) setState({ status: "error" });
        });
    };
  });

  const scheduleLoad = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => loadRef.current(), MOVE_SETTLE_MS);
  };

  // Create the map once.
  useEffect(() => {
    let cancelled = false;
    let created: Leaflet.Map | null = null;

    void Promise.all([import("leaflet"), placesApi.cities().catch(() => [])]).then(
      ([module, cities]) => {
        if (cancelled || !container.current) return;
        const L = (module as { default?: typeof Leaflet }).default ?? (module as typeof Leaflet);
        leafletRef.current = L;
        const view = initialView(paramsRef.current, cities);
        created = L.map(container.current, {
          center: [view.center.lat, view.center.lon],
          zoom: view.zoom,
          keyboard: true,
        });
        L.tileLayer(tilesUrl, { attribution: mapAttribution(), maxZoom: 18 }).addTo(created);
        markersRef.current = L.layerGroup().addTo(created);
        created.on("moveend", scheduleLoad);
        created.on("click", (event: Leaflet.LeafletMouseEvent) => {
          if (!drawingRef.current) return;
          if (areaRef.current.length >= MAX_POLYGON_VERTICES) return;
          const next = [...areaRef.current, { lat: event.latlng.lat, lon: event.latlng.lng }];
          areaRef.current = next;
          setArea(next);
        });
        mapRef.current = created;
        loadRef.current();
      },
    );

    return () => {
      cancelled = true;
      if (timer.current) clearTimeout(timer.current);
      created?.remove();
      mapRef.current = null;
      markersRef.current = null;
    };
    // The map is created once per tile server; later criteria arrive through paramsRef.
  }, [tilesUrl]);

  // New criteria (a filter changed): same view, new homes.
  const criteriaKey = JSON.stringify(params);
  useEffect(() => {
    paramsRef.current = params;
    loadRef.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [criteriaKey]);

  // Draw what came back.
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    const layer = markersRef.current;
    if (!L || !map || !layer || state.status !== "ready") return;
    layer.clearLayers();

    for (const cluster of state.data.clusters ?? []) {
      const marker = L.marker([cluster.lat, cluster.lon], {
        keyboard: true,
        title: clusterName(cluster),
        icon: L.divIcon({
          className: CLUSTER_ICON,
          html: `<span class="${CLUSTER_LABEL}">${cluster.count}</span>`,
          iconSize: [40, 40],
        }),
      });
      const zoomIn = () => map.setView([cluster.lat, cluster.lon], Math.max(map.getZoom() + 2, 13));
      marker.on("click", zoomIn);
      marker.on("add", () => labelMarker(marker, clusterName(cluster), zoomIn));
      layer.addLayer(marker);
    }

    for (const pin of state.data.pins ?? []) {
      const marker = L.marker([pin.lat, pin.lon], {
        keyboard: true,
        title: pinName(pin),
        icon: L.divIcon({
          className: PIN_ICON,
          html: `<span class="${PIN_LABEL}">${escapeHtml(pinText(pin))}</span>`,
          iconSize: undefined,
          iconAnchor: [0, 0],
        }),
      });
      const open = () => setSelected(pin);
      marker.on("click", open);
      marker.on("add", () => labelMarker(marker, pinName(pin), open));
      layer.addLayer(marker);
    }
  }, [state]);

  // The drawn area, as a line while drawing and a shape when done.
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!L || !map) return;
    areaLayerRef.current?.remove();
    areaLayerRef.current = null;
    if (area.length === 0) return;
    const points = area.map((point) => [point.lat, point.lon] as [number, number]);
    areaLayerRef.current = (
      drawing ? L.polyline(points, { color: "#0f766e" }) : L.polygon(points, { color: "#0f766e" })
    ).addTo(map);
  }, [area, drawing]);

  function startDrawing() {
    drawingRef.current = true;
    areaRef.current = [];
    setArea([]);
    setDrawing(true);
    setSelected(null);
  }

  function finishDrawing() {
    drawingRef.current = false;
    setDrawing(false);
    if (areaRef.current.length < 3) {
      areaRef.current = [];
      setArea([]);
    }
    loadRef.current();
  }

  function clearArea() {
    drawingRef.current = false;
    areaRef.current = [];
    setArea([]);
    setDrawing(false);
    loadRef.current();
  }

  const total = state.status === "ready" ? state.data.total : null;

  return (
    <div className="relative h-full w-full">
      <div
        ref={container}
        className="h-full w-full"
        role="application"
        aria-label="Map of the homes that match your search. Use the arrow keys to move and plus or minus to zoom."
        data-map-canvas
      />

      <div className="absolute top-2 right-2 z-[1000] flex flex-col items-end gap-2">
        {drawing ? (
          <div className="flex gap-2">
            <Button size="sm" onClick={finishDrawing} disabled={area.length > 0 && area.length < 3}>
              Done ({area.length}/{MAX_POLYGON_VERTICES})
            </Button>
            <Button size="sm" variant="outline" className="bg-background" onClick={clearArea}>
              Cancel
            </Button>
          </div>
        ) : area.length >= 3 ? (
          <Button size="sm" variant="outline" className="bg-background" onClick={clearArea}>
            <X className="size-4" />
            Clear area
          </Button>
        ) : (
          <Button size="sm" variant="outline" className="bg-background" onClick={startDrawing}>
            <PenLine className="size-4" />
            Draw an area
          </Button>
        )}
        {drawing && (
          <p className="max-w-56 rounded-md bg-background/95 px-2 py-1 text-xs shadow">
            Click the map to add corners, at least 3 and at most {MAX_POLYGON_VERTICES}, then press
            Done.
          </p>
        )}
      </div>

      <p
        role="status"
        className="absolute bottom-2 left-2 z-[1000] rounded-md bg-background/95 px-2 py-1 text-xs shadow"
      >
        {state.status === "error"
          ? "Couldn't load the homes for this part of the map."
          : total === null
            ? "Loading homes…"
            : `${total} ${total === 1 ? "home" : "homes"} in this ${area.length >= 3 ? "area" : "view"}`}
      </p>

      {selected && (
        <div
          className="absolute right-2 bottom-2 z-[1000] w-64 rounded-lg border bg-background p-3 text-sm shadow-lg"
          data-map-selected
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="font-semibold">{pinText(selected)}</p>
              <p className="text-muted-foreground">{pinName(selected)}</p>
            </div>
            <button
              type="button"
              aria-label="Close"
              className="rounded p-1 hover:bg-muted"
              onClick={() => setSelected(null)}
            >
              <X className="size-4" />
            </button>
          </div>
          <Button asChild size="sm" className="mt-2 w-full">
            <Link href={listingPath(selected)}>View home</Link>
          </Button>
        </div>
      )}
    </div>
  );
}

/**
 * Markers are focusable (Leaflet's `keyboard` option); make them buttons a
 * screen reader can name and that Enter or Space activates.
 */
function labelMarker(marker: Leaflet.Marker, name: string, activate: () => void) {
  const element = marker.getElement();
  if (!element) return;
  element.setAttribute("role", "button");
  element.setAttribute("aria-label", name);
  element.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    event.stopPropagation();
    activate();
  });
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}
