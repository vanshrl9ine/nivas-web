import { describe, expect, it } from "vitest";

import {
  PLACEMENT_STATUS_LABELS,
  chartMax,
  dayLabel,
  deliveryCsvFilename,
  formatCtr,
  formatDay,
  whySoFew,
} from "./delivery";

describe("delivery figures", () => {
  it("shows the click rate as a percentage, or a dash with no impressions", () => {
    expect(formatCtr(0.4)).toBe("40%");
    expect(formatCtr(0.025)).toBe("2.5%");
    expect(formatCtr(0)).toBe("0%");
    expect(formatCtr(null)).toBe("–");
  });

  it("names IST days without shifting them", () => {
    expect(formatDay("2026-12-16")).toBe("16 Dec");
    expect(formatDay("2027-01-01")).toBe("1 Jan");
  });

  it("explains the days a listing could not be shown, in text", () => {
    expect(whySoFew({ ineligibleDays: [] })).toBeNull();
    expect(whySoFew({ ineligibleDays: ["2026-12-14"] })).toBe(
      "Why so few? Your listing could not be shown on 1 day (14 Dec) because it was closed, paused or under review. Promoted homes are shown only while the listing is live.",
    );
    const many = whySoFew({
      ineligibleDays: ["01", "02", "03", "04", "05", "06", "07"].map((d) => `2026-12-${d}`),
    });
    expect(many).toContain("7 days (1 Dec, 2 Dec, 3 Dec, 4 Dec, 5 Dec and 2 more)");
  });

  it("labels each day for hover and screen readers, marking days not live", () => {
    expect(
      dayLabel({ day: "2026-12-16", impressions: 5, clicks: 2, leads: 1, eligible: true }),
    ).toBe("16 Dec: 5 impressions, 2 clicks, 1 enquiry");
    expect(
      dayLabel({ day: "2026-12-14", impressions: 0, clicks: 0, leads: 0, eligible: false }),
    ).toBe("14 Dec: 0 impressions, 0 clicks, 0 enquiries (listing not live)");
  });

  it("scales the chart to the busiest day, never to zero", () => {
    expect(chartMax([])).toBe(1);
    expect(
      chartMax([
        { day: "a", impressions: 3, clicks: 0, leads: 0, eligible: true },
        { day: "b", impressions: 9, clicks: 0, leads: 0, eligible: true },
      ]),
    ).toBe(9);
  });

  it("has a label for every placement status and a CSV fallback name", () => {
    expect(Object.keys(PLACEMENT_STATUS_LABELS).sort()).toEqual([
      "ENDED",
      "LIVE",
      "MOVED",
      "RELEASED",
    ]);
    expect(deliveryCsvFilename("0123456789abcdef")).toBe("delivery-01234567.csv");
  });
});
