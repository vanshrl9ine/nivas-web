import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { PlacementDelivery } from "@/lib/api/types";
import { boostEndedMessage, creditReasonLabel, reviewHoldNote } from "@/lib/delivery";
import { formatDate, formatRupees, humanise } from "@/lib/format";

import { PlacementDeliveryCard } from "./placement-delivery";

const placement: PlacementDelivery = {
  placementId: "p-1",
  surface: "SEARCH_TOP",
  surfaceName: "Top of search",
  scopeKey: "bengaluru",
  scopeName: "Bengaluru",
  startsOn: "2026-12-14",
  endsOn: "2027-01-12",
  status: "LIVE",
  impressions: 5,
  clicks: 2,
  ctr: 0.4,
  leads: 1,
  days: [
    { day: "2026-12-14", impressions: 0, clicks: 0, leads: 0, eligible: false },
    { day: "2026-12-15", impressions: 5, clicks: 2, leads: 1, eligible: true },
  ],
  ineligibleDays: ["2026-12-14"],
};

function text(markup: string): string {
  return markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
}

describe("PlacementDeliveryCard (FE2-14)", () => {
  it("shows the fixture as 5 impressions, 2 clicks, 40% and 1 enquiry", () => {
    const shown = text(renderToStaticMarkup(createElement(PlacementDeliveryCard, { placement })));
    expect(shown).toContain("Top of search");
    expect(shown).toContain("Bengaluru");
    expect(shown).toContain("Live");
    expect(shown).toMatch(/Impressions 5 Clicks 2 Click rate 40% Enquiries 1/);
  });

  it("marks the day the listing was not live in text, in the note and the table", () => {
    const markup = renderToStaticMarkup(createElement(PlacementDeliveryCard, { placement }));
    expect(text(markup)).toContain("Why so few? Your listing could not be shown on 1 day (14 Dec)");
    expect(text(markup)).toContain("14 Dec (not live)");
    expect(markup).toContain(
      'aria-label="14 Dec: 0 impressions, 0 clicks, 0 enquiries (listing not live)"',
    );
  });

  it("says how many alerts carried an alert placement", () => {
    const shown = text(
      renderToStaticMarkup(
        createElement(PlacementDeliveryCard, {
          placement: {
            ...placement,
            surface: "ALERT_EMAIL",
            surfaceName: "Alert emails",
            sends: 12,
          },
        }),
      ),
    );
    expect(shown).toContain("Sent in alerts 12");
    expect(shown).toContain("Sent in 12 alerts");
  });

  it("leaves the chart out of the compact list", () => {
    const markup = renderToStaticMarkup(
      createElement(PlacementDeliveryCard, { placement, compact: true }),
    );
    expect(markup).not.toContain("Impressions per day");
    expect(markup).toContain("Why so few?");
  });
});

describe("review hold (DEC-96)", () => {
  it("says a live boost is paused while the listing is reviewed, and that days are credited", () => {
    const shown = text(
      renderToStaticMarkup(
        createElement(PlacementDeliveryCard, {
          placement: { ...placement, pausedFrom: "2026-12-15" },
        }),
      ),
    );
    expect(shown).toContain("Live");
    expect(shown).toContain(
      `Paused while this listing is reviewed (since ${formatDate("2026-12-15")}). Days it is not shown are credited.`,
    );
  });

  it("says nothing without a hold, or once the boost is no longer live", () => {
    for (const shown of [
      renderToStaticMarkup(createElement(PlacementDeliveryCard, { placement })),
      renderToStaticMarkup(
        createElement(PlacementDeliveryCard, {
          placement: { ...placement, status: "ENDED", pausedFrom: "2026-12-15" },
        }),
      ),
    ]) {
      expect(shown).not.toContain("data-review-hold");
    }
    expect(reviewHoldNote(null)).toBeNull();
  });

  it("names REVIEW_HOLD credit notes, and humanises codes it does not know", () => {
    expect(creditReasonLabel("REVIEW_HOLD")).toBe("Not shown during review");
    expect(creditReasonLabel("ended_early")).toBe("Boost ended early");
    expect(creditReasonLabel("ADMIN_CANCELLED")).toBe("Cancelled by Nivas");
    expect(creditReasonLabel("SOMETHING_NEW")).toBe(humanise("SOMETHING_NEW"));
  });
});

describe("credit notes (W3-QA2-FE2-1, W3-QA2-BE2-1)", () => {
  it("labels every reason monetization sends", () => {
    // Placement.ReleaseReason, plus CreditNoteService.REVIEW_HOLD.
    expect(creditReasonLabel("OWNER_ENDED")).toBe("Boost ended early");
    expect(creditReasonLabel("LISTING_CLOSED")).toBe("Listing closed");
    expect(creditReasonLabel("ADMIN_CANCELLED")).toBe("Cancelled by Nivas");
    expect(creditReasonLabel("REVIEW_HOLD")).toBe("Not shown during review");
  });

  it("shows a missing amount as a dash, never NaN", () => {
    for (const amount of [undefined, null, Number.NaN]) {
      expect(formatRupees(amount)).toBe("—");
    }
    expect(boostEndedMessage({ number: "CN-1" })).toBe(
      "Boost ended. Credit note CN-1 is on the order.",
    );
    expect(boostEndedMessage({ number: "CN-1", amount: 1250 })).toBe(
      `Boost ended. Credit note CN-1 for ${formatRupees(1250)} is on the order.`,
    );
    expect(boostEndedMessage(null)).toBe("Boost ended.");
  });
});
