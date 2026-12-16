import { describe, expect, it } from "vitest";

import {
  CATEGORY_LABELS,
  DELETE_CONSEQUENCES,
  GST_STATES,
  gstStateName,
  gstinCheckCharacter,
  gstinProblem,
  gstinStateCode,
  withPreference,
} from "@/lib/account";
import type { NotificationPreferences } from "@/lib/api/types";

const prefs: NotificationPreferences = {
  categories: [
    { key: "ALERTS", email: true, inApp: true, sms: false, whatsapp: null, locked: false },
    { key: "TRANSACTIONAL", email: true, inApp: true, sms: true, whatsapp: null, locked: true },
    { key: "TIPS_AND_OFFERS", email: true, inApp: null, sms: null, whatsapp: null, locked: false },
  ],
};

describe("withPreference (FE2-23)", () => {
  it("changes one switch and leaves the rest", () => {
    const next = withPreference(prefs, "ALERTS", "email", false);
    expect(next.categories[0]).toEqual({ ...prefs.categories[0], email: false });
    expect(next.categories[1]).toBe(prefs.categories[1]);
    expect(prefs.categories[0].email).toBe(true);
  });

  it("never changes a locked row", () => {
    const next = withPreference(prefs, "TRANSACTIONAL", "email", false);
    expect(next.categories[1].email).toBe(true);
  });

  it("never switches on a channel the category doesn't use", () => {
    const next = withPreference(prefs, "TIPS_AND_OFFERS", "sms", true);
    expect(next.categories[2].sms).toBeNull();
  });
});

describe("gstinProblem", () => {
  it("allows a blank GSTIN", () => {
    expect(gstinProblem("")).toBeNull();
    expect(gstinProblem(null)).toBeNull();
    expect(gstinProblem("   ")).toBeNull();
  });

  it("accepts a well-formed GSTIN in any case", () => {
    expect(gstinProblem("29ABCDE1234F1ZW")).toBeNull();
    expect(gstinProblem(" 29abcde1234f1zw ")).toBeNull();
  });

  it("explains a wrong length and a wrong shape", () => {
    expect(gstinProblem("29ABCDE1234F1Z")).toBe("A GSTIN has 15 characters.");
    expect(gstinProblem("29ABCDE1234F1X5")).toMatch(/doesn't look like a GSTIN/);
    expect(gstinProblem("AAABCDE1234F1Z5")).toMatch(/doesn't look like a GSTIN/);
  });

  it("catches a typo through the check character", () => {
    expect(gstinCheckCharacter("29ABCDE1234F1Z")).toBe("W");
    expect(gstinProblem("29ABCDE1234F1Z5")).toMatch(/One of the characters is wrong/);
    expect(gstinProblem("29ABCDE1234F2ZW")).toMatch(/One of the characters is wrong/);
  });

  it("reads the State code", () => {
    expect(gstinStateCode("29ABCDE1234F1ZW")).toBe("29");
    expect(gstinStateCode("")).toBeNull();
    expect(gstinStateCode("X9")).toBeNull();
  });
});

describe("labels", () => {
  it("label every category and say what deleting does", () => {
    for (const entry of Object.values(CATEGORY_LABELS)) {
      expect(entry.label).not.toBe("");
      expect(entry.hint).not.toBe("");
    }
    expect(DELETE_CONSEQUENCES.length).toBeGreaterThanOrEqual(4);
  });
});

describe("GST States", () => {
  it("names a State from its code and knows every code once", () => {
    expect(gstStateName("29")).toBe("Karnataka");
    expect(gstStateName("27")).toBe("Maharashtra");
    expect(gstStateName("99")).toBe("99");
    expect(gstStateName("")).toBeNull();
    const codes = GST_STATES.map((state) => state.code);
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes.every((code) => /^\d{2}$/.test(code))).toBe(true);
  });
});
