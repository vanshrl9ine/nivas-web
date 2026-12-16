import { describe, expect, it } from "vitest";

import { REDACTED, redactContactDetails } from "./redact";

describe("redactContactDetails", () => {
  it.each([
    "Call 9876543210 now",
    "Call +91 98765 43210",
    "Call +91-98765-43210",
    "WhatsApp (987) 654-3210",
    "landline 080 4123 4567",
    "mail priya.s@example.com",
  ])("hides %s", (text) => {
    const out = redactContactDetails(text);
    expect(out).toContain(REDACTED);
    expect(out).not.toMatch(/\d{5}|@/);
  });

  it.each([
    "3 BHK, 1,314 sq ft, built 2019, ₹1,54,00,000",
    "Near 5th Cross, 560034",
    "Floor 2 of 5",
  ])("leaves ordinary numbers alone: %s", (text) => {
    expect(redactContactDetails(text)).toBe(text);
  });
});
