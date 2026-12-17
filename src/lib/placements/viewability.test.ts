import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ViewabilityTimer } from "./viewability";

describe("ViewabilityTimer (≥ 50 % for ≥ 1 s, once)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("fires after a second at half visibility or more", () => {
    const seen = vi.fn();
    const timer = new ViewabilityTimer(seen);
    timer.update(0.5);
    vi.advanceTimersByTime(999);
    expect(seen).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it("does not fire below half visibility", () => {
    const seen = vi.fn();
    const timer = new ViewabilityTimer(seen);
    timer.update(0.49);
    vi.advanceTimersByTime(5000);
    expect(seen).not.toHaveBeenCalled();
  });

  it("does not fire when scrolled past in under half a second", () => {
    const seen = vi.fn();
    const timer = new ViewabilityTimer(seen);
    timer.update(1);
    vi.advanceTimersByTime(400);
    timer.update(0);
    vi.advanceTimersByTime(5000);
    expect(seen).not.toHaveBeenCalled();
  });

  it("restarts the second when the slot comes back", () => {
    const seen = vi.fn();
    const timer = new ViewabilityTimer(seen);
    timer.update(0.8);
    vi.advanceTimersByTime(900);
    timer.update(0.2);
    timer.update(0.8);
    vi.advanceTimersByTime(900);
    expect(seen).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it("keeps counting while the ratio changes above the threshold", () => {
    const seen = vi.fn();
    const timer = new ViewabilityTimer(seen);
    timer.update(0.6);
    vi.advanceTimersByTime(500);
    timer.update(1);
    vi.advanceTimersByTime(500);
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it("never fires twice", () => {
    const seen = vi.fn();
    const timer = new ViewabilityTimer(seen);
    timer.update(1);
    vi.advanceTimersByTime(1000);
    timer.update(0);
    timer.update(1);
    vi.advanceTimersByTime(5000);
    expect(seen).toHaveBeenCalledTimes(1);
    expect(timer.fired).toBe(true);
  });

  it("pauses while the page is hidden", () => {
    const seen = vi.fn();
    const timer = new ViewabilityTimer(seen);
    timer.update(1);
    vi.advanceTimersByTime(500);
    timer.setPageVisible(false);
    vi.advanceTimersByTime(5000);
    expect(seen).not.toHaveBeenCalled();
    timer.setPageVisible(true);
    vi.advanceTimersByTime(1000);
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it("stops for good once disposed", () => {
    const seen = vi.fn();
    const timer = new ViewabilityTimer(seen);
    timer.update(1);
    timer.dispose();
    vi.advanceTimersByTime(5000);
    expect(seen).not.toHaveBeenCalled();
  });
});
