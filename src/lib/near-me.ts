/** Said when "Near me" gets no position. The search stays as it is. */
export const NO_LOCATION =
  "We couldn't get your location. Allow location for this site in your browser, or pick a city or locality instead.";

/**
 * Where the person is, or null when the browser can't say or they refuse.
 * Never a made-up place: homes "near me" must be near them.
 */
export function currentPoint(
  geolocation: Geolocation | undefined,
): Promise<{ lat: number; lon: number } | null> {
  return new Promise((resolve) => {
    if (!geolocation) return resolve(null);
    geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lon: coords.longitude }),
      () => resolve(null),
      { timeout: 5000 },
    );
  });
}
