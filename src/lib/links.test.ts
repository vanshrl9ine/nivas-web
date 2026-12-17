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

  it("refuses control characters that URL parsing would drop (W1-FE2-3)", () => {
    for (const value of [
      "/\t/evil.example",
      "/\n/evil.example",
      "/\r//evil.example",
      "/\t/evil.example/login",
      "/%09/evil.example".replace("%09", "\t"),
      "/\u0000/evil.example",
      "/a\\b",
    ]) {
      expect(safeInternalHref(value), JSON.stringify(value)).toBeNull();
    }
    // Still encoded (the query parameter was decoded once already): not a path.
    expect(safeInternalHref("%2F%2Fevil.example")).toBeNull();
  });

  it("returns the parsed path, which stays on the site", () => {
    expect(safeInternalHref("/%2F/evil.example")).toBe("/%2F/evil.example");
    expect(safeInternalHref("/a/../../b")).toBe("/b");
    expect(safeInternalHref("  /search?city=pune  ")).toBe("/search?city=pune");
    for (const value of ["/%2F/evil.example", "/a/../../b"]) {
      const href = safeInternalHref(value)!;
      expect(new URL(href, "https://nivas.example").origin).toBe("https://nivas.example");
    }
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
