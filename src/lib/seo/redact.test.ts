import { describe, expect, it } from "vitest";

import { hasContactDetails, hasPhoneNumber, normaliseForContactCheck, REDACTED, redactContactDetails } from "./redact";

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
    "mail ravi{at}gmail{dot}com",
    "mail ravi <at> gmail <dot> com",
    "mail priya at gmail dot com",
    "mail priya\u200b@gmail.com",
    "mail priya\uff20gmail.com",
  ])("hides %s", (raw) => {
    const text = JSON.parse(`"${raw}"`) as string;
    const out = redactContactDetails(text);
    expect(out).toContain(REDACTED);
    expect(out.replace(/\D/g, "").length).toBeLessThan(10);
    expect(out).not.toMatch(/@|[([{<]at[)\]}>]|gmail/i);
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

/**
 * The server's phone detector, case for case (`ContactDetailsTest` in
 * nivas-commons, B1-W3-2/3, DEC-99a b): a page hides exactly what the publish
 * check refuses, and shows what it lets through.
 */
describe("same phone rules as the server's ContactDetails", () => {
  // Every string in ContactDetailsTest at be1 f6e3e4f (DEC-115 i, requests/be1-to-fe1.md), same answers (DEC-106 d).
  it.each([
    "Call 98 765 43210",
    "Call 9876543210 for a visit",
    "+91-98765-43210",
    "+91 98765 43210",
    "+919876543210",
    "091 98765 43210",
    "098765-43210",
    "(98765) 43210",
    "98.765.432.10",
    "9 8 7 6 5 4 3 2 1 0",
    "Contact: 98765/43210",
    "nine eight seven six five four three two one zero",
    "Nine Eight Seven Six Five, four three two one zero",
    "nine eight double seven six five four three two one",
    "98765 four three two one zero",
    "ｃａｌｌ ９８７６５４３２１０",
    "call 98765​43210",
    "Owner number is 7 0 2 2 8 8 1 1 4 4, call after six",
    "९८७६५४३२१० call",
    "Call 98,76,54,32,10",
    "Call 9876,543,210",
    "Call 98765,43,210",
    "Call 98,765,43,210",
    "Call 98765 43,210",
    "Call 9876 543 210",
    "Call 987-654-3210",
    "Call 98765, 43210",
    "Chennai 600040, call 9876543210",
    "(987) 654-3210",
    "WhatsApp (987) 654-3210",
    "+91 (98765) 43210",
    "098765-43210",
    "(98765) 43210",
    "+91 (987) 654 3210",
    "Call (+91) 98765-43210",
    "0 98765 43210",
    "+91 987 654 3210",
    "080 4123 4567",
    "022-2345 6789",
    "Office (080) 4123 4567",
    "011-23456789",
    "0484 2345678",
    "04652 234567",
    "Landline 08041234567",
    "Call 987 - 654 - 3210",
    "987  654  3210",
    "9876 - 543 - 210",
    "Call 987 . 654 . 3210",
    "987, 654, 3210",
    "080 - 4123 - 4567",
    "Call 987 / 654 / 3210",
    "Call 987, 654, 3210",
    "Call (987) - 654 - 3210",
    "Call 987 654 3210 about the 1200 sqft flat",
    "98765 43210 sqft",
    "987 654 3210, call for sqft details",
  ])("phoneNumbersAreFound: %s", (raw) => {
    const text = JSON.parse(`"${raw}"`) as string;
    expect(hasPhoneNumber(text)).toBe(true);
    expect(hasContactDetails(text)).toBe(true);
    const out = redactContactDetails(text);
    expect(out).toContain(REDACTED);
    expect(hasPhoneNumber(out)).toBe(false);
    expect(out.replace(/\D/g, "")).not.toMatch(/[6-9]\d{9}|0[1-9]\d{8}/);
  });

  it.each([
    "Mail priya.s@example.in for details",
    "priya dot s at gmail dot com",
    "write to priya (at) gmail (dot) com",
    "priya [at] gmail [dot] com",
    "See https://example.com/flat",
    "More photos on www.example.com",
    "Listed also on mybroker.in",
    "chat at wa.me/919876543210",
    "priya {at} gmail {dot} com",
    "priya <at> gmail <dot> com",
    "Flat 2, priya{at}gmail{dot}com",
    "priya<at>gmail.com",
    "priya (at) gmail <dot> com",
    "WhatsApp me for photos",
    "Whatsapp: available all day",
    "message on WhatsApp for a visit",
  ])("otherContactDetailsAreFound: %s", (text) => {
    expect(hasContactDetails(text)).toBe(true);
    const out = redactContactDetails(text);
    expect(out).toContain(REDACTED);
    expect(out).not.toMatch(/@|[([{<]at[)\]}>]|gmail|https?:|www\.|example\.com|mybroker|wa\.me|whats\s*app (?:me|for)|whatsapp:/i);
  });

  it.each([
    "1200 sqft carpet, 1450 sqft built-up, 3 BHK",
    "Rent ₹45,000 a month, deposit ₹2,70,000",
    "Price 1,25,00,000 negotiable",
    "Rent 65000-70000 depending on furnishing",
    "Expected 75,00,000 / 80,00,000",
    "PIN 560034, built in 2019, renovated 2023",
    "Flat 12, 9th floor of 14, 2 lifts, 4 wheeler parking",
    "Near Koramangala.In the evening the street is quiet",
    "Five minutes from the metro, two parks nearby, one covered parking",
    "Maintenance 3500 per month, 6 months deposit, available from 1 January 2027",
    "RERA PRM/KA/RERA/1251/309/PR/180209/001539",
    "Society has a WhatsApp group for residents",
    "Distance: 2.5 km to Silk Board, 1.2 km to Forum Mall",
    "Areas 1100 1250 1400 1600 sqft available",
    "Anna Nagar, Chennai 600040, 1200 sqft",
    "Chennai - 600040. 1200 sqft",
    "Velachery, Chennai 600042, built 2019",
    "Chennai 600042 2019",
    "Pincode: 700091 | 1150 sqft | 2 BHK",
    "Salt Lake, Kolkata 700091, 2021 construction",
    "Kochi 682024, 1600 sqft",
    "Kakkanad, Kochi 682030 - 1850 sq ft",
    "Unit sizes 750 / 950 / 1250 sq ft",
    "Carpet area options 650, 850, 1100 sqft",
    "Price range 45,00,000 - 98,50,000",
    "Rent 68,500 to 72,500 a month",
    "Plot area (1200) 1500 sqft",
    "Floors 0, 1, 2 and 3; 1200 sqft each",
    "Sizes 0800-1200 sqft",
    "RERA P51800012345",
    "RERA PRM/KA/RERA/1251/309/PR/171014/000287",
    "Chennai 600040 1200 sqft",
    "1200 - 1500 - 1800 sqft",
    "Sizes 650 - 850 - 1100 sqft",
    "Sizes 750  950  1250 sq ft",
    "Sizes 1200  1500  1800 sqft",
    "Plots of 650 850 1250 sq yds",
    "Options 750, 950, 1250 sq. ft",
    "Options 750, 950, 1250, sq.ft",
    "Sizes 650 / 870 / 1120 square feet",
    "Carpet 7250, 850, 990 sqm",
    "Land 650 850 1120 cents",
    "Plots 650 850 1120 gaj",
    "Plots 650 850 1120 Guntha",
    "Farm plots 650 850 1120 acres",
    "Studios 650 - 820 - 1140 SFT",
    "Units 650, 850, 1120 square metres",
  ])("ordinaryListingTextIsNot: %s", (text) => {
    expect(hasPhoneNumber(text)).toBe(false);
    expect(hasContactDetails(text)).toBe(false);
    expect(redactContactDetails(text)).toBe(normaliseForContactCheck(text));
  });

  // DEC-99a, DEC-106 (c): a mobile split six and four reads like a PIN code and an area, and is not found on
  // either side. Pinned so the two never drift apart; changing it is a DEC and a change on both sides.
  it.each(["Call 987654 3210", "987654 3210"])("theSixAndFourSplitIsAKnownGap: %s", (text) => {
    expect(hasPhoneNumber(text)).toBe(false);
    expect(hasContactDetails(text)).toBe(false);
    expect(redactContactDetails(text)).toBe(text);
  });
});
