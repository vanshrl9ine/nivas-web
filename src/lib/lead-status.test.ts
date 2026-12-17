import { describe, expect, it } from "vitest";

import { canMoveLead, leadStatusOptions, leadSourceLabel } from "@/lib/lead-status";

describe("lead status moves", () => {
  it("lets a new enquiry go anywhere but stay new", () => {
    expect(leadStatusOptions("NEW")).toEqual(["NEW", "CONTACTED", "QUALIFIED", "CLOSED", "SPAM"]);
  });

  it("never returns a worked lead to NEW", () => {
    for (const from of ["CONTACTED", "QUALIFIED", "CLOSED"] as const) {
      expect(canMoveLead(from, "NEW")).toBe(false);
    }
  });

  it("only un-marks spam, back to NEW", () => {
    expect(leadStatusOptions("SPAM")).toEqual(["NEW", "SPAM"]);
  });

  it("reopens a closed lead but cannot mark it spam", () => {
    expect(leadStatusOptions("CLOSED")).toEqual(["CONTACTED", "QUALIFIED", "CLOSED"]);
  });

  it("steps back within an open lead", () => {
    expect(canMoveLead("QUALIFIED", "CONTACTED")).toBe(true);
    expect(canMoveLead("CONTACTED", "QUALIFIED")).toBe(true);
  });
});

describe("leadSourceLabel (BE3-03)", () => {
  it("names enquiries and number views, and nothing else", () => {
    expect(leadSourceLabel("ENQUIRY")).toBe("Enquiry");
    expect(leadSourceLabel("CONTACT_REVEAL")).toBe("Viewed your number");
    expect(leadSourceLabel("WEB")).toBeNull();
    expect(leadSourceLabel(null)).toBeNull();
  });
});
