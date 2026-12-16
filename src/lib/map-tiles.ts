/**
 * Maps need a tile server, set with NEXT_PUBLIC_MAP_TILES_URL. Without one no
 * map is offered anywhere, and no third-party request is made.
 */
export function mapTilesConfigured(url = process.env.NEXT_PUBLIC_MAP_TILES_URL): boolean {
  return Boolean(url && url.trim());
}
