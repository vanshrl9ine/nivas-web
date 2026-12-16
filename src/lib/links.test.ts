import { describe, expect, it } from "vitest";

import { safeInternalHref, whatsappLink } from "@/lib/links";

describe("safeInternalHref", () => {
  it("accepts same-site paths", () => {
    expect(safeInternalHref("/dashboard/leads")).toBe("/dashboard/leads");
    expect(safeInternalHref("/properties/1?x=2#y")).toBe("/properties/1?x=2#y");
  });

  it("refuses anything that leaves the site", () => {
    expect(safeInternalHref("https://evil.example")).toBeNull();
    expect(safeInternalHref("//evil.example")).toBeNull();
    expect(safeInternalHref("/\\evil.example")).toBeNull();
    expect(safeInternalHref("javascript:alert(1)")).toBeNull();
  });

  it("treats empty as absent", () => {
    expect(safeInternalHref(null)).toBeNull();
    expect(safeInternalHref("")).toBeNull();
    expect(safeInternalHref(undefined)).toBeNull();
  });
});

describe("whatsappLink", () => {
  it("keeps the international number as digits", () => {
    expect(whatsappLink("+91 98765 43210")).toBe("https://wa.me/919876543210");
  });

  it("adds India's code to a bare mobile number", () => {
    expect(whatsappLink("9876543210")).toBe("https://wa.me/919876543210");
  });

  it("refuses what cannot be a phone number", () => {
    expect(whatsappLink("12345")).toBeNull();
    expect(whatsappLink("")).toBeNull();
    expect(whatsappLink(null)).toBeNull();
  });
});
