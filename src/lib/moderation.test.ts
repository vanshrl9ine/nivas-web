import { describe, expect, it } from "vitest";

import type { ModerationQueueItem } from "@/lib/api/types";

import { auditActionLabel, clocks, elapsed, flagLabel, TAKEDOWN_REASON_LABELS } from "./moderation";

const NOW = Date.parse("2026-12-16T12:00:00Z");
const hoursAgo = (hours: number) => new Date(NOW - hours * 3_600_000).toISOString();

function item(changes: Partial<ModerationQueueItem> = {}): ModerationQueueItem {
  const oldest = hoursAgo(30);
  return {
    listing: { id: "l1", ref: "B1R2", title: "2 BHK", status: "ACTIVE", city: "Bengaluru" },
    openReports: 3,
    reasons: [{ reason: "FRAUD_ADVANCE_PAYMENT", count: 3 }],
    oldestReportAt: oldest,
    acknowledgedAt: null,
    overdue: true,
    flags: [],
    dueBy: {
      ack24h: hoursAgo(6),
      resolve15d: new Date(NOW + 14 * 86_400_000 - 6 * 3_600_000).toISOString(),
    },
    ...changes,
  };
}

describe("moderation clocks (T-21)", () => {
  it("words the age and both clocks, and says Overdue past 24 h unacknowledged", () => {
    const time = clocks(item(), NOW);
    expect(time.age).toBe("Oldest report 30 hours ago");
    expect(time.ack).toBe("Acknowledge overdue by 6 hours");
    expect(time.resolve).toBe("Resolve within 13 days");
    expect(time.overdue).toBe(true);
  });

  it("is not overdue inside 24 h, and an acknowledgement stops the first clock", () => {
    const fresh = item({
      oldestReportAt: hoursAgo(2),
      overdue: false,
      dueBy: { ack24h: hoursAgo(-22), resolve15d: hoursAgo(-358) },
    });
    expect(clocks(fresh, NOW)).toMatchObject({
      overdue: false,
      ack: "Acknowledge within 22 hours",
    });
    const acked = item({ acknowledgedAt: hoursAgo(1), overdue: false });
    expect(clocks(acked, NOW)).toMatchObject({ overdue: false, ack: "Acknowledged 1 hour ago" });
  });

  it("has no clocks for an item without reports", () => {
    const time = clocks(
      item({ oldestReportAt: null, dueBy: null, overdue: false, openReports: 0 }),
      NOW,
    );
    expect(time).toEqual({ age: null, overdue: false, ack: null, resolve: null });
  });

  it("counts in minutes, hours, then days", () => {
    expect(elapsed(hoursAgo(0.25), NOW)).toBe("15 minutes");
    expect(elapsed(hoursAgo(1), NOW)).toBe("1 hour");
    expect(elapsed(hoursAgo(47), NOW)).toBe("47 hours");
    expect(elapsed(hoursAgo(72), NOW)).toBe("3 days");
  });
});

describe("moderation labels", () => {
  it("labels every takedown reason, audit action and known flag", () => {
    expect(Object.keys(TAKEDOWN_REASON_LABELS)).toHaveLength(7);
    expect(auditActionLabel("TAKEDOWN")).toBe("Taken down");
    expect(auditActionLabel("SOMETHING_NEW")).toBe("something new");
    expect(flagLabel("AUTO_HIDDEN")).toBe("Hidden after reports");
    expect(flagLabel("NEW_CODE")).toBe("New code");
  });
});
