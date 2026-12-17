import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { editListingErrorCopy } from "./edit-listing";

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
