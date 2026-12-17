import { describe, expect, it } from "vitest";

import { adminListingKey, isListingUuid } from "./admin-listing-id";

describe("adminListingKey (W1-FE2-2)", () => {
  it("accepts a listing UUID or a ref", () => {
    expect(adminListingKey("19574E64-C30E-413E-8464-0B9E785FC5AF")).toBe(
      "19574e64-c30e-413e-8464-0b9e785fc5af",
    );
    expect(adminListingKey("b1r2k0a1")).toBe("b1r2k0a1");
  });

  it("refuses anything that could reach another admin endpoint", () => {
    for (const segment of [
      "../users/7b0c1c9e-0000-4000-8000-000000000001/deactivate?",
      "..%2Fusers%2Fx%2Fdeactivate%3F",
      "..",
      "",
      "b1r2k0a1/../x",
      "b1r2k0ai",
      "19574e64-c30e-413e-8464-0b9e785fc5af?x=1",
    ]) {
      expect(adminListingKey(segment), segment).toBeNull();
    }
  });

  it("tells a UUID from anything else", () => {
    expect(isListingUuid("19574e64-c30e-413e-8464-0b9e785fc5af")).toBe(true);
    expect(isListingUuid("b1r2k0a1")).toBe(false);
    expect(isListingUuid(null)).toBe(false);
  });
});
