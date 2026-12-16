import { describe, expect, it } from "vitest";

import type { SeoListingDetail } from "@/lib/api/types-seo";
import { publicReraId } from "@/lib/seo/redact";

import { specRows } from "./specs";

const BASE = {
  listingType: "SALE",
  propertyType: "APARTMENT",
  bedrooms: 2,
  amenities: [],
} as unknown as SeoListingDetail;

const rera = (reraId: string | null) =>
  specRows({ ...BASE, reraId } as SeoListingDetail).find((row) => row.label === "Project RERA")?.value;

describe("Project RERA row (W2-GATE-2)", () => {
  it("shows registration numbers", () => {
    for (const id of ["PRM/KA/RERA/1251/309/PR/171014/000435", "TN/29/Building/0044/2023", "UPRERAPRJ12345", "DLRERA2020P0012"]) {
      expect(rera(id)).toBe(id);
    }
  });

  it("drops free text that could carry contact details", () => {
    for (const id of [
      "Call 98765 43210 x@y.in",
      "PRM/KA/RERA 9876543210",
      "RERA 98765-43210",
      "RERA 98765.43210",
      "rera@builder.in",
      "9876543210",
      "P51800012345",
      "call me",
      "RERA ०९८७६५४५४७",
    ]) {
      expect(rera(id), id).toBeUndefined();
      expect(publicReraId(id), id).toBeNull();
    }
    expect(rera(null)).toBeUndefined();
  });
});
