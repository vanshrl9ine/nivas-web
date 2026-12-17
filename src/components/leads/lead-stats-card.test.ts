import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { LeadStats } from "@/lib/api/types";

import { LeadStatsFigures } from "./lead-stats-card";

const stats: LeadStats = {
  windowDays: 30,
  total: 8,
  newCount: 6,
  responded: 2,
  responseRatePercent: 25,
  medianFirstResponseMinutes: 90,
};

describe("enquiry stats on the one-listing view (PM-SELLER-04)", () => {
  it("says the figures cover all your listings while one listing's enquiries are shown", () => {
    const markup = renderToStaticMarkup(createElement(LeadStatsFigures, { stats, scoped: true }));
    expect(markup).toContain("All your listings");
    expect(markup).toContain(">8<");
  });

  it("needs no label on the all-enquiries view", () => {
    const markup = renderToStaticMarkup(createElement(LeadStatsFigures, { stats, scoped: false }));
    expect(markup).not.toContain("All your listings");
  });

  it("is scoped exactly when the page filters to one listing", () => {
    const source = readFileSync(
      join(__dirname, "../../app/dashboard/leads/leads-view.tsx"),
      "utf8",
    );
    expect(source).toContain('scoped={Boolean(propertyId) && view === "all"}');
  });
});
