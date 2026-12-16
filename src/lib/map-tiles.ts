/**
 * Tile server settings for every map (F-14, F-37). Without
 * NEXT_PUBLIC_MAP_TILES_URL no map is offered anywhere and no third-party
 * request is made. The attribution is what the tile provider's terms ask to
 * be shown, defaulting to OpenStreetMap's.
 */
export function mapTilesUrl(url = process.env.NEXT_PUBLIC_MAP_TILES_URL): string | null {
  const trimmed = url?.trim();
  return trimmed ? trimmed : null;
}

export function mapTilesConfigured(url = process.env.NEXT_PUBLIC_MAP_TILES_URL): boolean {
  return mapTilesUrl(url) !== null;
}

export function mapAttribution(text = process.env.NEXT_PUBLIC_MAP_TILES_ATTRIBUTION): string {
  const trimmed = text?.trim();
  // Plain text only: Leaflet renders the attribution as HTML.
  return (trimmed || "© OpenStreetMap contributors").replace(/[<>]/g, "");
}
