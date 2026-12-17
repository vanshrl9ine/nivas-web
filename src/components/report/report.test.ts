import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// Radix portals render nothing on the server; render dialog content in place
// so its attributes can be read (UAT-213).
vi.mock("radix-ui", async (importOriginal) => {
  const actual = await importOriginal<typeof import("radix-ui")>();
  const inPlace = ({ children }: { children?: ReactNode }) => children;
  return {
    ...actual,
    Dialog: { ...actual.Dialog, Portal: inPlace },
  };
});

// Signed out unless a test says the viewer owns the listing (PM-SELLER-10).
const viewer = vi.hoisted(() => ({ own: false }));
vi.mock("@/components/contact/use-contact-reveal", () => ({ useOwnListing: () => viewer.own }));

import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";

import { ReportListingButton, ReportListingDialog } from "./report-listing-button";

describe("ReportListingButton (FE2-10)", () => {
  it("is not offered to the listing's own seller (PM-SELLER-10)", () => {
    viewer.own = true;
    try {
      const markup = renderToStaticMarkup(createElement(ReportListingButton, { listingId: "l1" }));
      expect(markup).toBe("");
    } finally {
      viewer.own = false;
    }
  });

  it("renders a labelled button and no dialog until pressed", () => {
    const markup = renderToStaticMarkup(createElement(ReportListingButton, { listingId: "l1" }));
    expect(markup).toContain("Report this listing");
    expect(markup).toContain('type="button"');
    expect(markup).not.toContain('role="dialog"');
  });

  it("is the dialog's trigger, so Escape returns focus to it (UAT-213)", () => {
    const markup = renderToStaticMarkup(createElement(ReportListingButton, { listingId: "l1" }));
    expect(markup).toContain('aria-haspopup="dialog"');
    expect(markup).toContain('aria-expanded="false"');
  });

  it("renders nothing while the stand-alone dialog is closed", () => {
    const markup = renderToStaticMarkup(
      createElement(ReportListingDialog, { listingId: "l1", open: false, onOpenChange: () => {} }),
    );
    expect(markup).toBe("");
  });

  it("opens as a modal dialog with aria-modal", () => {
    const markup = renderToStaticMarkup(
      createElement(ReportListingDialog, { listingId: "l1", open: true, onOpenChange: () => {} }),
    );
    expect(markup).toMatch(
      /role="dialog"[^>]*aria-modal="true"|aria-modal="true"[^>]*role="dialog"/,
    );
    expect(markup).toContain("Report this listing");
  });
});

describe("Sheet", () => {
  it("is aria-modal like every dialog (UAT-213)", () => {
    const markup = renderToStaticMarkup(
      createElement(
        Sheet,
        { open: true },
        createElement(SheetContent, null, createElement(SheetTitle, null, "Filters")),
      ),
    );
    expect(markup).toMatch(
      /role="dialog"[^>]*aria-modal="true"|aria-modal="true"[^>]*role="dialog"/,
    );
  });
});
