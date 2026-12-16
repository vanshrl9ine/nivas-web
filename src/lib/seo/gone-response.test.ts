import { describe, expect, it } from "vitest";

import type { GoneInfo } from "@/lib/api/types-seo";

import { goneResponse } from "./gone-response";

const info: GoneInfo = {
  code: "listing_gone",
  ref: "k7m2x9qa",
  slug: "2-bhk-apartment-for-rent-in-koramangala-bengaluru",
  status: "RENTED",
  closedAt: "2026-12-16T14:06:43Z",
  citySlug: "bengaluru",
  localityUrlSlug: "koramangala",
  listingType: "RENT",
  propertyType: "APARTMENT",
  bedrooms: 2,
};

describe("goneResponse", () => {
  it("answers 410, noindex, cacheable for 5 minutes, as HTML", async () => {
    const response = goneResponse(info);
    expect(response.status).toBe(410);
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex");
    expect(response.headers.get("Cache-Control")).toBe("public, max-age=300");
    expect(response.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
    expect(await response.text()).toContain("/city/bengaluru");
  });
});
