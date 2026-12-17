import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { ModerationQueueItem } from "@/lib/api/types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/admin",
}));

const { QueueItem } = await import("./queue-item");

const NOW = Date.parse("2026-12-16T12:00:00Z");

const item: ModerationQueueItem = {
  listing: {
    id: "l1",
    ref: "B1R2",
    title: "2 BHK near the metro",
    status: "ACTIVE",
    city: "Bengaluru",
  },
  openReports: 2,
  reasons: [
    { reason: "FRAUD_ADVANCE_PAYMENT", count: 1 },
    { reason: "AGENT_AS_OWNER", count: 1 },
  ],
  oldestReportAt: new Date(NOW - 30 * 3_600_000).toISOString(),
  acknowledgedAt: null,
  overdue: true,
  flags: [{ code: "AUTO_HIDDEN", detail: "Hidden after reports from verified users" }],
  dueBy: { ack24h: new Date(NOW - 6 * 3_600_000).toISOString(), resolve15d: null },
};

function text(markup: string) {
  return markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
}

describe("QueueItem (FE2-11)", () => {
  it("shows reasons, counts, the clocks and Overdue as a word", () => {
    const shown = text(
      renderToStaticMarkup(createElement(QueueItem, { item, now: NOW, onChanged: () => {} })),
    );
    expect(shown).toContain("2 BHK near the metro");
    expect(shown).toContain("Overdue");
    expect(shown).toContain("2 open reports");
    expect(shown).toContain("They asked for money before a visit × 1");
    expect(shown).toContain("An agent is posing as the owner × 1");
    expect(shown).toContain("Oldest report 30 hours ago");
    expect(shown).toContain("Hidden after reports");
    for (const action of ["Acknowledge", "Take down", "Dismiss reports", "Audit log"]) {
      expect(shown).toContain(action);
    }
    expect(shown).not.toContain("Deactivate seller");
  });

  it("offers seller actions when the queue names the seller, and restore when closed", () => {
    const shown = text(
      renderToStaticMarkup(
        createElement(QueueItem, {
          item: {
            ...item,
            listing: { ...item.listing, status: "ARCHIVED" },
            seller: {
              userId: "u1",
              displayName: "Ravi",
              sellerType: "OWNER",
              firstListedAt: new Date(NOW - 5 * 3_600_000).toISOString(),
            },
          },
          now: NOW,
          onChanged: () => {},
        }),
      ),
    );
    expect(shown).toContain("Restore");
    expect(shown).not.toContain("Take down");
    expect(shown).toContain("Change seller type");
    expect(shown).toContain("Deactivate seller");
    expect(shown).toContain("Ravi (Owner)");
    // be1: "new seller" is read from when the first listing went live.
    expect(shown).toContain("first listed 5 hours ago");
  });
});
