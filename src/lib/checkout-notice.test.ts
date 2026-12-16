import { describe, expect, it } from "vitest";

import type { EntitlementsResponse } from "@/lib/api/types";
import { listingPackNotice, onPaidPlan } from "@/lib/checkout-notice";

const now = new Date("2026-12-16T12:00:00Z");

const pack = (code: string, listingQuota: number | null, durationDays = 30) => ({
  code,
  packageType: "LISTING" as const,
  durationDays,
  listingQuota,
});

const plan = (over: Partial<EntitlementsResponse>): EntitlementsResponse => ({
  packageCode: "PRO_25",
  packageName: "Pro 25",
  expiresAt: "2026-12-26T12:00:00Z",
  listingsAllowed: 25,
  listingsUsed: 3,
  listingsRemaining: 22,
  autoVerify: false,
  ...over,
});

describe("listingPackNotice", () => {
  it("says the same pack extends the plan from its current end", () => {
    expect(listingPackNotice(pack("PRO_25", 25), plan({}), now)).toEqual({
      kind: "extend",
      until: new Date("2027-01-25T12:00:00Z"),
    });
  });

  it("says another pack replaces the plan and drops the days left", () => {
    expect(listingPackNotice(pack("STARTER_5", 5), plan({}), now)).toEqual({
      kind: "replace",
      currentName: "Pro 25",
      daysLeft: 10,
    });
  });

  it("warns when the new pack is too small for what is live", () => {
    expect(listingPackNotice(pack("STARTER_5", 5), plan({ listingsUsed: 25 }), now)).toEqual({
      kind: "too-small",
      live: 25,
      allowed: 5,
    });
  });

  it("treats the free plan as an upgrade, whatever is live", () => {
    expect(
      listingPackNotice(pack("STARTER_5", 5), plan({ expiresAt: null, packageName: "Free" }), now),
    ).toEqual({ kind: "upgrade-from-free", currentName: "Free" });
  });

  it("does not extend a plan that has already ended", () => {
    const ended = plan({ expiresAt: "2026-12-01T00:00:00Z", listingsUsed: 25 });
    expect(listingPackNotice(pack("PRO_25", 25), ended, now)).toEqual({
      kind: "replace",
      currentName: "Pro 25",
      daysLeft: 0,
    });
  });

  it("says nothing for boosts or before the plan has loaded", () => {
    expect(listingPackNotice({ ...pack("BOOST", null), packageType: "BOOST" }, plan({}), now)).toBeNull();
    expect(listingPackNotice(pack("PRO_25", 25), null, now)).toBeNull();
  });
});

describe("onPaidPlan", () => {
  it("is true only with an end date", () => {
    expect(onPaidPlan(plan({}))).toBe(true);
    expect(onPaidPlan(plan({ expiresAt: null }))).toBe(false);
    expect(onPaidPlan(undefined)).toBe(false);
  });
});
