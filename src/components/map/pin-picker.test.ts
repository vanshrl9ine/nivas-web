import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  BIG_NUDGE_PX,
  NUDGE_PX,
  nudgeOffset,
  pinLabel,
  roundCoordinate,
} from "@/components/map/pin-keys";
import { PinPicker } from "@/components/map/pin-picker";

describe("PinPicker (FE1-20)", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("renders nothing without a tile server", () => {
    vi.stubEnv("NEXT_PUBLIC_MAP_TILES_URL", "");
    const markup = renderToStaticMarkup(
      createElement(PinPicker, {
        value: { latitude: 12.9, longitude: 77.6 },
        onChange: () => undefined,
      }),
    );
    expect(markup).toBe("");
  });

  it("moves the pin with the arrow keys, further with Shift", () => {
    expect(nudgeOffset("ArrowUp", false)).toEqual([0, -NUDGE_PX]);
    expect(nudgeOffset("ArrowRight", true)).toEqual([BIG_NUDGE_PX, 0]);
    expect(nudgeOffset("Enter", false)).toBeNull();
  });

  it("keeps six decimals and says where the pin is", () => {
    expect(roundCoordinate(12.93512345678)).toBe(12.935123);
    expect(pinLabel({ latitude: 12.935, longitude: 77.625 })).toMatch(
      /^Map pin at 12.93500, 77.62500\./,
    );
    expect(pinLabel(null)).toMatch(/No pin yet/);
  });
});
