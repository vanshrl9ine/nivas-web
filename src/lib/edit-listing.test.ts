import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { PROPERTY_STATUSES } from "@/lib/api/types";

import { editListingErrorCopy, editListingHeading } from "./edit-listing";

const page = () => readFileSync(join(__dirname, "../app/dashboard/listings/[id]/page.tsx"), "utf8");

describe("the edit route when the listing can't be loaded (PM-SELLER-13)", () => {
  it("has an h1 for a missing listing and for someone else's", () => {
    expect(editListingErrorCopy({ status: 404 }).title).toBe("Listing not found");
    expect(editListingErrorCopy({ status: 403 }).title).toBe("That isn't your listing");
    expect(editListingErrorCopy({ status: 500 }).title).toBe("Could not load this listing");
  });

  it("never shows the API's detail, which names the listing id", () => {
    for (const status of [404, 403, 500, 0]) {
      expect(editListingErrorCopy({ status }).body).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}/);
    }
    const source = page();
    expect(source).not.toContain("error.userMessage");
    expect(source).toContain('<h1 className="text-2xl font-semibold">{copy.title}</h1>');
  });
});

describe("a closed listing's edit page (PM-SELLER-11)", () => {
  it("is headed Closed listing for sold, rented and archived listings only", () => {
    for (const status of PROPERTY_STATUSES) {
      expect(editListingHeading(status), status).toBe(
        ["SOLD", "RENTED", "ARCHIVED"].includes(status) ? "Closed listing" : "Edit listing",
      );
    }
  });

  it("disables every control and drops the save buttons", () => {
    expect(page()).toContain('<fieldset disabled={closed} className="min-w-0">');
    expect(page()).toContain("<ListingForm existing={property} readOnly={closed} />");
    const form = readFileSync(join(__dirname, "../components/listing-form.tsx"), "utf8");
    expect(form).toMatch(/\{readOnly \? \(\s*<p[^>]*data-read-only>/);
    expect(form).toContain("if (!readOnly) void save(false);");
    expect(form).toContain("disabled={readOnly}");
    const uploader = readFileSync(
      join(__dirname, "../components/media/photo-uploader.tsx"),
      "utf8",
    );
    expect(uploader).toContain("if (!disabled && !full) addFiles(");
    expect(uploader).toContain("if (disabled || event.button !== 0) return;");
  });

  it("disables every Radix Select too, which a disabled fieldset doesn't stop (RC-WEB-CORRECTNESS-2)", () => {
    const form = readFileSync(join(__dirname, "../components/listing-form.tsx"), "utf8");
    const selects = form.match(/<Select\b[^>]*?>|<Select\n[\s\S]*?\n\s*>/g) ?? [];
    expect(selects.length).toBe(6);
    for (const select of selects) expect(select).toContain("disabled={readOnly}");
    expect(form).toMatch(/<LocationFields\s+disabled=\{readOnly\}/);
    const location = readFileSync(
      join(__dirname, "../components/listing-form/location/location-fields.tsx"),
      "utf8",
    );
    const citySelects = location.match(/<Select\b[^>]*>/g) ?? [];
    expect(citySelects.length).toBeGreaterThan(0);
    for (const select of citySelects) expect(select).toContain("disabled={disabled}");
  });
});
