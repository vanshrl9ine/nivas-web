import { describe, expect, it } from "vitest";

import { passwordProblem } from "@/lib/validation";

describe("passwordProblem", () => {
  it("refuses fewer than 12 characters", () => {
    expect(passwordProblem("elevenchars")).toMatch(/at least 12/);
    expect(passwordProblem("twelve chars")).toBeNull();
  });

  it("accepts exactly 72 ASCII characters and refuses 73", () => {
    expect(passwordProblem("a".repeat(72))).toBeNull();
    expect(passwordProblem("a".repeat(73))).toMatch(/at most 72 bytes/);
  });

  it("counts bytes, not characters, at the top end", () => {
    // 30 characters, 90 bytes: fine by length, past BCrypt's limit.
    expect(passwordProblem("₹".repeat(30))).toMatch(/at most 72 bytes/);
    expect(passwordProblem("₹".repeat(24))).toBeNull();
  });
});
