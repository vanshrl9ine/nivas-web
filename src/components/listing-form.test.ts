/**
 * W1-FE2-6: a new listing never starts with someone else's photos. With
 * uploads off (the launch default) the form used to prefill three stock
 * photos, which passed the "at least one photo" check if left alone.
 */
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const source = readFileSync("src/components/listing-form.tsx", "utf8");

describe("listing form photos", () => {
  it("starts a new listing with no photos", () => {
    expect(source).toMatch(/existing \? fromExisting\(existing\) : EMPTY/);
    expect(source).toMatch(/const EMPTY: FormState = \{[\s\S]*?photos: \[\],\n\};/);
  });

  it("has no stock photos and no sample-photo button", () => {
    expect(source).not.toMatch(/unsplash/i);
    expect(source).not.toMatch(/sample photos?/i);
  });
});
