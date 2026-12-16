/**
 * When a promoted slot counts as seen (PL-8, PL-9): at least half of it in
 * the viewport, continuously, for at least one second, while the page is
 * visible. Fires once and then ignores everything.
 *
 * Plain logic over `update(ratio)` and `setPageVisible()`, so it is tested
 * with fake timers; the hook feeds it from an IntersectionObserver.
 */
export const VIEWABLE_RATIO = 0.5;
export const VIEWABLE_DWELL_MS = 1000;

export class ViewabilityTimer {
  private ratio = 0;
  private visible = true;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private done = false;
  private readonly onViewable: () => void;

  constructor(onViewable: () => void) {
    this.onViewable = onViewable;
  }

  /** The slot's latest intersection ratio (0 when it left the viewport). */
  update(ratio: number): void {
    this.ratio = ratio;
    this.evaluate();
  }

  /** The page was hidden (tab switch) or shown again. */
  setPageVisible(visible: boolean): void {
    this.visible = visible;
    this.evaluate();
  }

  get fired(): boolean {
    return this.done;
  }

  dispose(): void {
    this.stop();
    this.done = true;
  }

  private evaluate(): void {
    if (this.done) return;
    if (this.visible && this.ratio >= VIEWABLE_RATIO) {
      if (this.timer === null) {
        this.timer = setTimeout(() => {
          this.timer = null;
          this.done = true;
          this.onViewable();
        }, VIEWABLE_DWELL_MS);
      }
    } else {
      this.stop();
    }
  }

  private stop(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
}
