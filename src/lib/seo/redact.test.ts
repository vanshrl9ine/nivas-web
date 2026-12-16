import { describe, expect, it } from "vitest";

import { hasContactDetails, normaliseForContactCheck, REDACTED, redactContactDetails } from "./redact";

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

  // W2-GATE-3: every variant the wave-2 privacy gate found getting through.
  it.each([
    "Call 98765 - 43210",
    "Call 98765 -- 43210",
    "Call 98765 / 43210",
    "Call 98765_43210",
    "Call 98765 , 43210",
    "Call 98765,43210",
    "Call 98765 - 432 - 10",
    "Call 98765\u200b43210",
    "Call 9876\u200d5\u200c43210",
    "call \u096f\u096e\u096d\u096c\u096b\u096a\u096b\u096a\u096d\u0966",
    "call \u0aef\u0aee\u0aed\u0aec\u0aeb \u0aea\u0ae9\u0ae8\u0ae7\u0ae6",
    "Call \uff19\uff18\uff17\uff16\uff15\uff14\uff13\uff12\uff11\uff10",
    "PRM/KA/RERA 9876543210",
    "mail priya @ gmail.com",
    "mail priya@ gmail . com",
    "mail priya [at] gmail [dot] com",
    "mail priya(at)gmail.com",
    "mail ravi(at)gmail(dot)com",
    "mail priya at gmail dot com",
    "mail priya\u200b@gmail.com",
    "mail priya\uff20gmail.com",
  ])("hides %s", (raw) => {
    const text = JSON.parse(`"${raw}"`) as string;
    const out = redactContactDetails(text);
    expect(out).toContain(REDACTED);
    expect(out.replace(/\D/g, "").length).toBeLessThan(10);
    expect(out).not.toMatch(/@|\(at\)|\[at\]|gmail/i);
    expect(hasContactDetails(text)).toBe(true);
  });

  it.each([
    "Rent ₹25,000, deposit ₹1,00,000, maintenance ₹2,500",
    "Built 2019, ₹1,54,00,000 negotiable",
    "Flat at Koramangala, 2 km to the metro",
    "Meet at the gate at 10:30",
    "Sector 7, HSR Layout, Bengaluru 560102",
    "२ बीएचके फ्लैट, कोरमंगला",
  ])("still leaves ordinary text alone: %s", (text) => {
    expect(redactContactDetails(text)).toBe(normaliseForContactCheck(text));
    expect(hasContactDetails(text)).toBe(false);
  });

  it("normalises digits from Indic scripts and fullwidth forms, and drops invisible characters", () => {
    expect(normaliseForContactCheck("\u0968 \uff12 a\u200bb")).toBe("2 2 ab");
  });
});
