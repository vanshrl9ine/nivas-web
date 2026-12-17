import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api/client";
import { REPORT_REASONS } from "@/lib/api/types";

import { REPORT_REASON_LABELS, REPORT_THANKS, reportErrorMessage, reporterId } from "./report";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe("report listing (FE2-10)", () => {
  it("labels all seven reasons in words", () => {
    expect(Object.keys(REPORT_REASON_LABELS).sort()).toEqual([...REPORT_REASONS].sort());
    expect(REPORT_REASONS).toHaveLength(7);
  });

  it("thanks the reporter with the 24-hour promise", () => {
    expect(REPORT_THANKS).toBe("Thanks. Our team reviews reports within 24 hours.");
  });

  it("explains a repeat, a rate limit and a closed listing", () => {
    expect(reportErrorMessage(new ApiError({ status: 409, code: "already_reported" }))).toMatch(
      /^You've already reported this listing/,
    );
    expect(reportErrorMessage(new ApiError({ status: 429, code: "rate_limited" }))).toMatch(
      /a lot of reports/,
    );
    expect(reportErrorMessage(new ApiError({ status: 404, code: "listing_not_found" }))).toMatch(
      /no longer live/,
    );
    expect(reportErrorMessage(new Error("offline"))).toMatch(/couldn't send/);
  });

  it("keeps one random reporter id per browser", () => {
    const storage = memoryStorage();
    let n = 0;
    const generate = () => `0000000${++n}-0000-4000-8000-000000000000`;
    const first = reporterId(storage, generate);
    expect(first).toBe("00000001-0000-4000-8000-000000000000");
    expect(reporterId(storage, generate)).toBe(first);
  });

  it("replaces a stored value that is not a UUID, and survives blocked storage", () => {
    const storage = memoryStorage({ "nivas.reporter-id": "someone@example.com" });
    expect(reporterId(storage, () => "11111111-1111-4111-8111-111111111111")).toBe(
      "11111111-1111-4111-8111-111111111111",
    );
    const blocked = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(reporterId(blocked, () => "x")).toBeUndefined();
  });
});
