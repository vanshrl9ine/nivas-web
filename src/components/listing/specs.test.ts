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

describe("Project RERA row (W2-GATE-2, DEC-82)", () => {
  it("shows registration numbers, Maharashtra's single digit run included", () => {
    for (const id of [
      "P51800012345",
      "PRM/KA/RERA/1251/309/PR/171014/000287",
      "PRM/KA/RERA/1251/309/PR/171014/000435",
      "TN/29/Building/0044/2023",
      "UPRERAPRJ12345",
      "DLRERA2020P0012",
    ]) {
      expect(rera(id), id).toBe(id);
      expect(publicReraId(id), id).toBe(id);
    }
  });

  it("drops a value whose digits spell an Indian mobile, however they are split", () => {
    for (const id of [
      "98765/43210",
      "RERA 98765 43210",
      "+91 9876543210",
      "RERA 91 98765 43210",
      "RERA 0 98765-43210",
      "RERA 1 98765 43210",
      "RERA 98765  43210",
      "PRM/KA/RERA 9876543210",
      "RERA ९८७६५४३२१०",
      "RERA ９８７６５４３２１０",
    ]) {
      expect(rera(id), id).toBeUndefined();
      expect(publicReraId(id), id).toBeNull();
    }
  });

  it("drops anything outside the shape: other characters, no letter, no digit, wrong length", () => {
    for (const id of [
      "Call 98765 43210 x@y.in",
      "RERA 98765.43210",
      "rera@builder.in",
      "rera(at)gmail.com",
      "9876543210",
      "1234/5678",
      "call me",
      "Ready to move",
      "P5",
      `P${"1".repeat(40)}`,
    ]) {
      expect(rera(id), id).toBeUndefined();
      expect(publicReraId(id), id).toBeNull();
    }
    expect(rera(null)).toBeUndefined();
  });
});
