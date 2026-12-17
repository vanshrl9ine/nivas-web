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

/**
 * How many more of a placement package can still be bought in one scope
 * (PM-31), from `GET /api/v1/packages?scope=` for that scope. A package takes
 * `slotsPerSurface[s]` slots on each surface it uses, so it is sold out as
 * soon as any one surface has fewer free than it needs. "unknown" when the
 * response does not report a surface, so the page says nothing rather than
 * guess.
 */
export type SlotAvailability =
  | { kind: "unknown" }
  | { kind: "sold-out" }
  | { kind: "left"; count: number };

export function slotAvailability(
  salesPackage: Pick<PackageResponse, "slotsPerSurface" | "freeSlots">,
): SlotAvailability {
  const needs = Object.entries(salesPackage.slotsPerSurface).filter(([, slots]) => slots > 0);
  const free = salesPackage.freeSlots;
  if (needs.length === 0 || !free) return { kind: "unknown" };

  let count = Infinity;
  for (const [surface, slots] of needs) {
    const available = free[surface];
    if (available === undefined) return { kind: "unknown" };
    count = Math.min(count, Math.floor(available / slots));
  }
  return count === 0 ? { kind: "sold-out" } : { kind: "left", count };
}

/** The way out of a full plan while paid plans are off (PM-SELLER-05, DEC-112 c: never "upgrade"). */
export const PLAN_FULL_CTA = "Close a listing to publish another";

/** True when the plan has no live listing left to publish into. */
export function planIsFull(
  entitlements: Pick<EntitlementsResponse, "listingsRemaining"> | null | undefined,
): boolean {
  return entitlements != null && entitlements.listingsRemaining <= 0;
}

/**
 * What a full plan means, said before the seller tries to publish
 * (PM-SELLER-05). A bigger plan is offered only while paid plans are on.
 */
export function planFullMessage(
  entitlements: Pick<EntitlementsResponse, "listingsAllowed">,
  paid: boolean,
): string {
  const inUse =
    entitlements.listingsAllowed === 1
      ? "Your plan's one live listing is in use."
      : `All ${entitlements.listingsAllowed} live listings on your plan are in use.`;
  return `${inUse} Close a listing to publish another${paid ? ", or choose a bigger plan" : ""}.`;
}
