import { describe, expect, it } from "vitest";

import { isFlagOn as headersFlag } from "@/lib/security/headers";

import { isFlagOn } from "./flags";

describe("isFlagOn", () => {
  it("reads a flag the same way as the security headers do", () => {
    for (const value of [
      undefined,
      "",
      "true",
      "TRUE",
      " 1 ",
      "on",
      "yes",
      "false",
      "0",
      "off",
      "y",
    ]) {
      expect(isFlagOn(value), String(value)).toBe(headersFlag(value));
    }
    expect(isFlagOn("true")).toBe(true);
    expect(isFlagOn("false")).toBe(false);
  });
});
