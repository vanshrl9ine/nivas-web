import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ReportListingButton, ReportListingDialog } from "./report-listing-button";

describe("ReportListingButton (FE2-10)", () => {
  it("renders a labelled button and no dialog until pressed", () => {
    const markup = renderToStaticMarkup(createElement(ReportListingButton, { listingId: "l1" }));
    expect(markup).toContain("Report this listing");
    expect(markup).toContain('type="button"');
    expect(markup).not.toContain('role="dialog"');
  });

  it("renders nothing while the stand-alone dialog is closed", () => {
    const markup = renderToStaticMarkup(
      createElement(ReportListingDialog, { listingId: "l1", open: false, onOpenChange: () => {} }),
    );
    expect(markup).toBe("");
  });
});
