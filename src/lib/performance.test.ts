import { describe, expect, it } from "vitest";

import { describeComparison, formatChangePercent, formatConversion } from "./performance";

describe("formatChangePercent", () => {
  it("signs and rounds", () => {
    expect(formatChangePercent(24.6)).toBe("+25%");
    expect(formatChangePercent(-10.2)).toBe("−10%");
    expect(formatChangePercent(0.3)).toBe("No change");
  });
  it("is null with nothing to compare", () => {
    expect(formatChangePercent(null)).toBeNull();
    expect(formatChangePercent(undefined)).toBeNull();
  });
});

describe("describeComparison", () => {
  it("uses the percentage when there is one", () => {
    expect(describeComparison(150, 100, 50)).toBe("+50% on the 100 before");
  });
  it("says up from 0 when the previous period was empty", () => {
    expect(describeComparison(7, 0, null)).toBe("Up from 0 the period before");
    expect(describeComparison(0, 0, null)).toBe("None the period before either");
  });
  it("falls back to the previous figure", () => {
    expect(describeComparison(3, 4, null)).toBe("4 the period before");
  });
});

describe("formatConversion", () => {
  it("shows a dash when null", () => {
    expect(formatConversion(null)).toBe("—");
  });
  it("keeps one decimal", () => {
    expect(formatConversion(85.71)).toBe("85.7");
    expect(formatConversion(25)).toBe("25");
  });
});
