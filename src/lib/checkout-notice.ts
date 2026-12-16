import type { EntitlementsResponse, PackageResponse } from "@/lib/api/types";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * What buying a listing pack does to the plan the seller is on, said before
 * they pay (PM-9). Mirrors the monetization service: the same pack, still
 * running, is extended from its current end; any other pack replaces the
 * current plan the moment it is paid for, with no carry-over; and a pack too
 * small for the listings already live is refused (409) for a paid plan.
 */
export type CheckoutNotice =
  | { kind: "extend"; until: Date }
  | { kind: "replace"; currentName: string; daysLeft: number }
  | { kind: "upgrade-from-free"; currentName: string }
  | { kind: "too-small"; live: number; allowed: number };

export function listingPackNotice(
  salesPackage: Pick<PackageResponse, "code" | "packageType" | "durationDays" | "listingQuota">,
  current: EntitlementsResponse | null | undefined,
  now: Date = new Date(),
): CheckoutNotice | null {
  if (salesPackage.packageType !== "LISTING" || !current) return null;

  // The free plan never lapses and has no end date.
  const onFree = current.expiresAt === null;
  if (onFree) return { kind: "upgrade-from-free", currentName: current.packageName };

  const end = new Date(current.expiresAt as string);
  const running = end.getTime() > now.getTime();

  if (salesPackage.code === current.packageCode && running) {
    return { kind: "extend", until: new Date(end.getTime() + salesPackage.durationDays * DAY_MS) };
  }
  if (
    running &&
    salesPackage.listingQuota !== null &&
    current.listingsUsed > salesPackage.listingQuota
  ) {
    return { kind: "too-small", live: current.listingsUsed, allowed: salesPackage.listingQuota };
  }
  return {
    kind: "replace",
    currentName: current.packageName,
    daysLeft: running ? Math.ceil((end.getTime() - now.getTime()) / DAY_MS) : 0,
  };
}

/** A paid plan is running, so the free plan is no choice at all. */
export function onPaidPlan(current: EntitlementsResponse | null | undefined): boolean {
  return Boolean(current && current.expiresAt !== null);
}
