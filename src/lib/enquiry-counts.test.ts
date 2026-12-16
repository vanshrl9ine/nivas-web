import { describe, expect, it } from "vitest";

import { countIds, enquiryCountLabel, MAX_COUNT_IDS } from "./enquiry-counts";
import { PAID_PLANS_COMING_SOON, paidPlansEnabled } from "./paid-plans";

describe("enquiryCountLabel (FE2-08)", () => {
  it("says how many and how many are new", () => {
    expect(enquiryCountLabel({ total: 3, new: 1 })).toBe("3 enquiries (1 new)");
    expect(enquiryCountLabel({ total: 3, new: 0 })).toBe("3 enquiries");
    expect(enquiryCountLabel({ total: 1, new: 1 })).toBe("1 enquiry (1 new)");
  });

  it("reads a listing the API left out as none yet", () => {
    expect(enquiryCountLabel(undefined)).toBe("No enquiries yet");
    expect(enquiryCountLabel({ total: 0, new: 0 })).toBe("No enquiries yet");
  });

  it("asks about at most 50 distinct listings", () => {
    const ids = Array.from({ length: 60 }, (_, index) => `id-${index % 55}`);
    expect(countIds(ids)).toHaveLength(MAX_COUNT_IDS);
    expect(countIds(["a", "b", "a"])).toEqual(["a", "b"]);
  });
});

describe("paidPlansEnabled (DEC-04)", () => {
  it("is off unless the flag is set to a true value", () => {
    expect(paidPlansEnabled(undefined)).toBe(false);
    expect(paidPlansEnabled("")).toBe(false);
    expect(paidPlansEnabled("false")).toBe(false);
    expect(paidPlansEnabled("0")).toBe(false);
    expect(paidPlansEnabled("true")).toBe(true);
    expect(paidPlansEnabled("1")).toBe(true);
  });

  it("has the agreed coming-soon line", () => {
    expect(PAID_PLANS_COMING_SOON).toBe("Paid plans are coming soon");
  });
});
