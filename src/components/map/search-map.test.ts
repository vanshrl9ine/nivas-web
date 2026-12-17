import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { mapAttribution, mapTilesUrl } from "@/lib/map-tiles";
import { SearchMap } from "@/components/map/search-map";

describe("SearchMap without a tile server (FE1-21)", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("renders nothing at all", () => {
    vi.stubEnv("NEXT_PUBLIC_MAP_TILES_URL", "");
    expect(renderToStaticMarkup(createElement(SearchMap, { params: { city: "bengaluru" } }))).toBe(
      "",
    );
  });

  it("reads the tile settings, keeping the attribution plain text", () => {
    expect(mapTilesUrl(" ")).toBeNull();
    expect(mapTilesUrl("https://tiles.example/{z}/{x}/{y}.png")).toBe(
      "https://tiles.example/{z}/{x}/{y}.png",
    );
    expect(mapAttribution(undefined)).toBe("© OpenStreetMap contributors");
    expect(mapAttribution("<b>Tiles</b> © Example")).toBe("bTiles/b © Example");
  });
});
