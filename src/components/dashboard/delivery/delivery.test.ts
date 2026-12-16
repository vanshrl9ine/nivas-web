import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { PlacementDelivery } from "@/lib/api/types";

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
