import { describe, expect, it } from "vitest";

import { safeInternalHref } from "@/lib/links";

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
