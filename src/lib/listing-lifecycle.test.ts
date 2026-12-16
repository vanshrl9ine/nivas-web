import { describe, expect, it } from "vitest";

import { PROPERTY_STATUSES } from "@/lib/api/types";
import {
  canRefresh,
  canRepost,
  canTransition,
  closeTargets,
  describeExpiry,
  describeRefreshRefusal,
  isClosed,
  publishSteps,
} from "@/lib/listing-lifecycle";

/**
 * These mirror PropertyStatus.canTransitionTo in listing-service. A mismatch
 * either hides an action the owner is allowed, or offers one that always fails.
 */
describe("canTransition", () => {
  it("does not let a draft go live without review", () => {
    expect(canTransition("DRAFT", "ACTIVE")).toBe(false);
    expect(canTransition("DRAFT", "PENDING_REVIEW")).toBe(true);
    expect(canTransition("PENDING_REVIEW", "ACTIVE")).toBe(true);
  });

  it("never lets an owner expire a listing by hand", () => {
    for (const from of PROPERTY_STATUSES) {
      if (from === "EXPIRED") continue;
      expect(canTransition(from, "EXPIRED")).toBe(false);
    }
  });

  it("lets an expired listing come back, be withdrawn, or be edited", () => {
    expect(canTransition("EXPIRED", "ACTIVE")).toBe(true);
    expect(canTransition("EXPIRED", "ARCHIVED")).toBe(true);
    expect(canTransition("EXPIRED", "DRAFT")).toBe(true);
    expect(canTransition("EXPIRED", "SOLD")).toBe(false);
  });

  it("treats archived as terminal", () => {
    for (const to of PROPERTY_STATUSES) {
      expect(canTransition("ARCHIVED", to)).toBe(to === "ARCHIVED");
    }
  });

  it("only lets a sold or rented listing be archived", () => {
    expect(canTransition("SOLD", "ARCHIVED")).toBe(true);
    expect(canTransition("SOLD", "ACTIVE")).toBe(false);
    expect(canTransition("RENTED", "DRAFT")).toBe(false);
  });
});

describe("refresh and repost", () => {
  it("refreshes only live listings and reposts only expired ones", () => {
    for (const status of PROPERTY_STATUSES) {
      expect(canRefresh(status)).toBe(status === "ACTIVE");
      expect(canRepost(status)).toBe(status === "EXPIRED");
    }
  });

  it("does not count expired as closed", () => {
    expect(isClosed("EXPIRED")).toBe(false);
    expect(isClosed("SOLD")).toBe(true);
    expect(isClosed("ARCHIVED")).toBe(true);
  });
});

describe("closeTargets", () => {
  it("offers sold for a sale and rented for a rental, never both", () => {
    expect(closeTargets("ACTIVE", "SALE")).toEqual(["SOLD", "ARCHIVED"]);
    expect(closeTargets("ACTIVE", "RENT")).toEqual(["RENTED", "ARCHIVED"]);
  });

  it("only offers archive where nothing else is legal", () => {
    expect(closeTargets("DRAFT", "SALE")).toEqual(["ARCHIVED"]);
    expect(closeTargets("EXPIRED", "RENT")).toEqual(["ARCHIVED"]);
    expect(closeTargets("SOLD", "SALE")).toEqual(["ARCHIVED"]);
    expect(closeTargets("ARCHIVED", "SALE")).toEqual([]);
  });
});

describe("publishSteps", () => {
  it("routes a draft through review", () => {
    expect(publishSteps("DRAFT")).toEqual(["PENDING_REVIEW", "ACTIVE"]);
    expect(publishSteps("PENDING_REVIEW")).toEqual(["ACTIVE"]);
  });

  it("reposts an expired listing rather than re-publishing it", () => {
    expect(publishSteps("EXPIRED")).toEqual(["REPOST"]);
  });

  it("sends nothing for a listing that is already live", () => {
    // Re-sending ACTIVE would reset the expiry, i.e. a refresh without the cooldown.
    expect(publishSteps("ACTIVE")).toEqual([]);
  });

  it("refuses closed listings", () => {
    expect(publishSteps("SOLD")).toBeNull();
    expect(publishSteps("RENTED")).toBeNull();
    expect(publishSteps("ARCHIVED")).toBeNull();
  });
});

describe("describeExpiry", () => {
  const now = new Date("2026-12-16T12:00:00Z");
  const inDays = (days: number) => new Date(now.getTime() + days * 86_400_000).toISOString();

  it("says nothing for listings that have never been, or are no longer, live", () => {
    expect(describeExpiry("DRAFT", inDays(10), now)).toBeNull();
    expect(describeExpiry("SOLD", inDays(10), now)).toBeNull();
    expect(describeExpiry("ACTIVE", null, now)).toBeNull();
  });

  it("counts whole days left", () => {
    expect(describeExpiry("ACTIVE", inDays(30), now)).toEqual({
      label: "Expires in 30 days",
      tone: "ok",
    });
    expect(describeExpiry("ACTIVE", inDays(1.5), now)).toEqual({
      label: "Expires in 1 day",
      tone: "soon",
    });
  });

  it("warns inside the last week", () => {
    expect(describeExpiry("ACTIVE", inDays(7), now)?.tone).toBe("soon");
    expect(describeExpiry("ACTIVE", inDays(8), now)?.tone).toBe("ok");
    expect(describeExpiry("ACTIVE", inDays(0.25), now)?.label).toBe("Expires within a day");
  });

  it("flags a live listing past its expiry that the job has not reached yet", () => {
    expect(describeExpiry("ACTIVE", inDays(-0.01), now)?.tone).toBe("expired");
  });

  it("describes an expired listing", () => {
    const result = describeExpiry("EXPIRED", inDays(-3), now);
    expect(result?.tone).toBe("expired");
    expect(result?.label).toMatch(/^Expired /);
  });
});

describe("describeRefreshRefusal", () => {
  it("replaces the raw instant with a readable time", () => {
    const message =
      "This listing was refreshed recently; try again after 2026-12-17T10:00:00.123456Z";
    const result = describeRefreshRefusal(message);
    expect(result).toMatch(
      /^Already refreshed in the last 24 hours\. You can refresh again after /,
    );
    expect(result).not.toContain("T10:00");
    expect(result).toContain("2026");
  });

  it("passes any other message through unchanged", () => {
    expect(describeRefreshRefusal("Only a live listing can be refreshed; repost it instead")).toBe(
      "Only a live listing can be refreshed; repost it instead",
    );
  });
});
