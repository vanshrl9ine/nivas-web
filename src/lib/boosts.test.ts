import { describe, expect, it } from "vitest";

import type { OwnerListingResponse, PropertyStatus } from "@/lib/api/types";

import {
  INELIGIBLE_COPY,
  boostBlockedReason,
  boostChoices,
  boostSummary,
  endErrorMessage,
  moveErrorMessage,
  moveTargets,
} from "./boosts";

function listing(id: string, status: PropertyStatus, citySlug = "bengaluru"): OwnerListingResponse {
  return {
    id,
    ref: id.toUpperCase(),
    slug: id,
    citySlug,
    title: `Listing ${id}`,
    status,
    listingType: "SALE",
    propertyType: "APARTMENT",
    price: 1,
    city: citySlug,
    viewCount: 0,
    imageCount: 3,
    publishedAt: null,
    expiresAt: null,
    closedReason: null,
    updatedAt: null,
  };
}

describe("boostBlockedReason", () => {
  it("lets a live listing through and says why any other cannot", () => {
    expect(boostBlockedReason({ status: "ACTIVE" })).toBeNull();
    expect(boostBlockedReason({ status: "DRAFT" })).toBe("Draft: publish it first");
    expect(boostBlockedReason({ status: "EXPIRED" })).toBe("Expired: repost it first");
    expect(boostBlockedReason({ status: "SOLD" })).toBe("Closed as sold");
    expect(boostBlockedReason({ status: "ARCHIVED" })).toBe("Archived");
  });
});

describe("boostChoices", () => {
  it("puts live listings first and keeps the others, disabled with a reason", () => {
    const choices = boostChoices([
      listing("a", "DRAFT"),
      listing("b", "ACTIVE"),
      listing("c", "SOLD"),
      listing("d", "ACTIVE"),
    ]);
    expect(choices.map((choice) => choice.listing.id)).toEqual(["b", "d", "a", "c"]);
    expect(choices.map((choice) => choice.blocked)).toEqual([
      null,
      null,
      "Draft: publish it first",
      "Closed as sold",
    ]);
  });
});

describe("moveTargets", () => {
  it("offers other live listings only, same city first", () => {
    const targets = moveTargets(
      [
        listing("from", "ACTIVE"),
        listing("pune", "ACTIVE", "pune"),
        listing("draft", "DRAFT"),
        listing("blr", "ACTIVE"),
      ],
      "from",
      "bengaluru",
    );
    expect(targets.map((target) => target.id)).toEqual(["blr", "pune"]);
  });
});

describe("words", () => {
  it("summarises a boost with its end date", () => {
    expect(
      boostSummary({ surfaceName: "Top of search", scopeName: "Bengaluru", endsOn: "2027-01-14" }),
    ).toMatch(/^Top of search in Bengaluru until 14 Jan 2027$/);
  });

  it("explains each move refusal and falls back to the server's words", () => {
    expect(moveErrorMessage("scope_mismatch", "x")).toMatch(/stays where it was bought/);
    expect(moveErrorMessage("already_promoted", "x")).toMatch(/already has this boost/);
    // 409 placement_not_active: moved or ended meanwhile (BE2-20).
    expect(moveErrorMessage("placement_not_active", "x")).toMatch(/already been moved or ended/);
    expect(endErrorMessage("placement_not_active", "x")).toMatch(/already been moved or ended/);
    expect(endErrorMessage("other", "Server words")).toBe("Server words");
    expect(moveErrorMessage("other", "Server said no")).toBe("Server said no");
  });

  it("has copy for every ineligible reason", () => {
    for (const reason of ["listing_not_active", "not_your_listing", "sold_out"] as const) {
      expect(INELIGIBLE_COPY[reason].length).toBeGreaterThan(20);
    }
  });
});
