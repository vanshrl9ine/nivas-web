import { describe, expect, it } from "vitest";

import { currentPoint, NO_LOCATION } from "./near-me";

function browser(getCurrentPosition: Geolocation["getCurrentPosition"]): Geolocation {
  return { getCurrentPosition, watchPosition: () => 0, clearWatch: () => {} };
}

function failing(code: number): Geolocation {
  return browser((_, onError) => onError?.({ code } as GeolocationPositionError));
}

describe("currentPoint (Near me)", () => {
  it("is the person's own position when they allow it", async () => {
    const allowed = browser((onSuccess) =>
      onSuccess({ coords: { latitude: 17.448, longitude: 78.391 } } as GeolocationPosition),
    );
    expect(await currentPoint(allowed)).toEqual({ lat: 17.448, lon: 78.391 });
  });

  it("is null, never a made-up place, when refused, unavailable, timed out or unsupported", async () => {
    for (const code of [1, 2, 3]) expect(await currentPoint(failing(code)), `${code}`).toBeNull();
    expect(await currentPoint(undefined)).toBeNull();
  });

  it("says what to do instead", () => {
    expect(NO_LOCATION).toMatch(/allow location/i);
    expect(NO_LOCATION).toMatch(/pick a city or locality/);
  });
});
