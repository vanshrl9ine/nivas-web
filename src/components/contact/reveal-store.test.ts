import { afterEach, describe, expect, it, vi } from "vitest";

const reveal = vi.fn();
vi.mock("@/lib/api/endpoints", () => ({
  contactApi: { reveal: (id: string, body: unknown) => reveal(id, body) },
}));
const track = vi.fn();
vi.mock("@/lib/analytics", () => ({ track: (...args: unknown[]) => track(...args) }));
vi.mock("@/lib/placements/attribution", () => ({ takePromotionToken: () => null }));

import { ApiError } from "@/lib/api/client";
import type { ContactRevealResponse } from "@/lib/api/types";

import {
  publish,
  resetSharedReveals,
  runReveal,
  sharedReveal,
  subscribe,
  surfaceState,
} from "./reveal-store";
import { needsSheet } from "./sticky-contact-bar";

const LISTING = "19574e64-c30e-413e-8464-0b9e785fc5af";
const ME = "user-1";
const RESULT: ContactRevealResponse = {
  phone: "+919876543210",
  displayPhone: "+91 98765 43210",
  whatsappUrl: "https://wa.me/919876543210",
  seller: { displayName: "Priya S.", type: "OWNER" },
  address: null,
  revealedAt: "2026-12-16T10:00:00Z",
};

afterEach(() => {
  resetSharedReveals();
  reveal.mockReset();
  track.mockReset();
});

describe("one reveal per listing (W1-FE2-5)", () => {
  it("sends one request and one contact_reveal when the card and the bar both ask", async () => {
    reveal.mockResolvedValue(RESULT);
    await Promise.all([
      runReveal(LISTING, "contact_card", ME),
      runReveal(LISTING, "sticky_bar", ME),
    ]);
    expect(reveal).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith("contact_reveal", {
      listing_id: LISTING,
      cta_location: "contact_card",
      promotion: false,
    });
  });

  it("shows the bar the number the card revealed, without asking again", async () => {
    reveal.mockResolvedValue(RESULT);
    await runReveal(LISTING, "contact_card", ME);
    const entry = sharedReveal(LISTING);
    expect(surfaceState(entry, "sticky_bar", ME)).toEqual({ status: "revealed", result: RESULT });
    // The bar's "Call" needs no sheet, and pressing Show phone again sends nothing.
    expect(needsSheet(surfaceState(entry, "sticky_bar", ME), entry?.origin ?? null)).toBe(false);
    await runReveal(LISTING, "sticky_bar", ME);
    expect(reveal).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledTimes(1);
  });

  it("opens the bar's sheet only for a reveal the bar started", async () => {
    reveal.mockResolvedValue(RESULT);
    await runReveal(LISTING, "sticky_bar", ME);
    const entry = sharedReveal(LISTING);
    expect(needsSheet(surfaceState(entry, "sticky_bar", ME), entry?.origin ?? null)).toBe(true);
  });

  it("keeps the verify step on the surface that asked for it", () => {
    publish(LISTING, { state: { status: "verify" }, origin: "sticky_bar", userId: ME });
    const entry = sharedReveal(LISTING);
    expect(surfaceState(entry, "sticky_bar", ME)).toEqual({ status: "verify" });
    expect(surfaceState(entry, "contact_card", ME)).toEqual({ status: "idle" });
  });

  it("shows another account, or a signed-out visitor, nothing", async () => {
    reveal.mockResolvedValue(RESULT);
    await runReveal(LISTING, "contact_card", ME);
    expect(surfaceState(sharedReveal(LISTING), "contact_card", "user-2")).toEqual({
      status: "idle",
    });
    expect(surfaceState(sharedReveal(LISTING), "contact_card", null)).toEqual({ status: "idle" });
  });

  it("forgets the number when the listing's last surface unmounts", async () => {
    const card = subscribe(LISTING, () => {});
    const bar = subscribe(LISTING, () => {});
    reveal.mockResolvedValue(RESULT);
    await runReveal(LISTING, "contact_card", ME);
    card();
    expect(sharedReveal(LISTING)?.state.status).toBe("revealed");
    bar();
    expect(sharedReveal(LISTING)).toBeUndefined();
  });

  it("shares a refusal too: an unverified seller's 403 blocks both surfaces", async () => {
    reveal.mockRejectedValue(
      new ApiError({ code: "seller_enquiries_only", title: "Forbidden", status: 403 }),
    );
    await runReveal(LISTING, "contact_card", ME);
    const entry = sharedReveal(LISTING);
    expect(surfaceState(entry, "sticky_bar", ME)).toEqual({
      status: "blocked",
      block: "enquiries_only",
    });
    expect(track).not.toHaveBeenCalled();
  });
});
