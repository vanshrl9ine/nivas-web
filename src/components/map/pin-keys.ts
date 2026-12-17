/** Moving the listing pin from the keyboard (F-14): arrows by 10 px, with Shift by 50 px. */
export const NUDGE_PX = 10;
export const BIG_NUDGE_PX = 50;

export function nudgeOffset(key: string, shift: boolean): [number, number] | null {
  const step = shift ? BIG_NUDGE_PX : NUDGE_PX;
  switch (key) {
    case "ArrowUp":
      return [0, -step];
    case "ArrowDown":
      return [0, step];
    case "ArrowLeft":
      return [-step, 0];
    case "ArrowRight":
      return [step, 0];
    default:
      return null;
  }
}

/** Six decimals is about 10 cm: more is noise, less loses the building. */
export function roundCoordinate(value: number): number {
  return Number(value.toFixed(6));
}

export function pinLabel(value: { latitude: number; longitude: number } | null): string {
  return value
    ? `Map pin at ${value.latitude.toFixed(5)}, ${value.longitude.toFixed(5)}. Use the arrow keys to move it, with Shift for bigger steps.`
    : "No pin yet. Click the map to place one.";
}
