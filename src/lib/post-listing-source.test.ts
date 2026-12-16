import { describe, expect, it } from "vitest";

import { newListingHref, postListingSource } from "@/lib/post-listing-source";

describe("post listing source (FE2-25)", () => {
  it("reads a known source from the query string", () => {
    expect(postListingSource("?source=dashboard_zero")).toBe("dashboard_zero");
    expect(postListingSource("source=post_property_page&x=1")).toBe("post_property_page");
    expect(postListingSource(new URL(newListingHref("header"), "http://x").search)).toBe("header");
  });

  it("ignores anything else", () => {
    expect(postListingSource("")).toBeUndefined();
    expect(postListingSource("?source=someone%40example.com")).toBeUndefined();
    expect(postListingSource("?source=DASHBOARD_ZERO")).toBeUndefined();
  });
});
