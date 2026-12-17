import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api/client";

import {
  indianMobileE164,
  markPendingReveal,
  MOBILE_PLACEHOLDER,
  phoneHiddenMessage,
  phoneHiddenReason,
  REVEAL_MESSAGES,
  revealMessage,
  revealBlock,
  signInHref,
  SMS_UNAVAILABLE_MESSAGE,
  takePendingReveal,
  verifyPhoneMessage,
} from "./contact-reveal";

const problem = (status: number, code?: string) => new ApiError({ status, code, title: "x" });

describe("revealBlock (§3.5)", () => {
  it.each([
    [401, undefined, "sign_in"],
    [403, "phone_verification_required", "verify_phone"],
    [403, "seller_enquiries_only", "enquiries_only"],
    [404, "listing_not_found", "gone"],
    [409, "own_listing", "own_listing"],
    [429, "rate_limited", "rate_limited"],
    [503, "service_unavailable", "unavailable"],
    [500, undefined, "error"],
  ] as const)("maps %i %s to %s", (status, code, block) => {
    expect(revealBlock(problem(status, code))).toBe(block);
  });

  it("words an unexpected 403 neutrally, without implying the seller chose it (DEC-64)", () => {
    expect(revealMessage("enquiries_only", "owner")).toBe(
      "This owner's number isn't available. Send a message below and they'll get back to you.",
    );
    expect(revealMessage("enquiries_only", "agent")).toBe(
      "This agent's number isn't available. Send a message below and they'll get back to you.",
    );
    expect(revealMessage("enquiries_only", "owner")).not.toMatch(/prefers/);
    expect(revealMessage("gone", "owner")).toBe(REVEAL_MESSAGES.gone);
  });

  it("decides up front whether there is a number to offer (DEC-64, F-46)", () => {
    const verified = { phoneVerified: true };
    const unverified = { phoneVerified: false };
    expect(phoneHiddenReason({ contactPreference: "PHONE_AND_ENQUIRY" }, verified)).toBeNull();
    expect(phoneHiddenReason({ contactPreference: null }, verified)).toBeNull();
    expect(phoneHiddenReason({ contactPreference: "PHONE_AND_ENQUIRY" }, unverified)).toBe(
      "unverified",
    );
    expect(phoneHiddenReason({ contactPreference: "ENQUIRY_ONLY" }, unverified)).toBe(
      "enquiries_only",
    );
    expect(phoneHiddenMessage("unverified", "agent")).toBe(
      "This agent hasn't verified their number yet, so it isn't shown. Send a message below and they'll get back to you.",
    );
  });

  it("treats anything that is not an API error as a plain failure", () => {
    expect(revealBlock(new TypeError("fetch failed"))).toBe("error");
  });

  it("has copy for every block, none of it technical", () => {
    for (const message of Object.values(REVEAL_MESSAGES)) {
      expect(message).not.toMatch(/\b(api|http|error code|\d{3})\b/i);
    }
    expect(REVEAL_MESSAGES.rate_limited).toBe(
      "You've seen a lot of numbers today. Try again later.",
    );
  });
});

describe("verifyPhoneMessage (§3.7)", () => {
  it("explains a failed SMS without blaming the visitor", () => {
    expect(verifyPhoneMessage(problem(503, "sms_unavailable"))).toBe(SMS_UNAVAILABLE_MESSAGE);
    expect(verifyPhoneMessage(problem(503))).toBe(SMS_UNAVAILABLE_MESSAGE);
  });

  it("covers a wrong code, a number in use and too many requests", () => {
    expect(verifyPhoneMessage(problem(400, "invalid_code"))).toMatch(/didn't match/);
    expect(verifyPhoneMessage(problem(409, "phone_in_use"))).toMatch(/another account/);
    expect(verifyPhoneMessage(problem(429))).toMatch(/Too many codes/);
    expect(verifyPhoneMessage(new Error("boom"))).toMatch(/Something went wrong/);
  });
});

describe("indianMobileE164", () => {
  it.each([
    ["9876543210", "+919876543210"],
    ["98765 43210", "+919876543210"],
    ["+91 98765-43210", "+919876543210"],
    ["919876543210", "+919876543210"],
    ["09876543210", "+919876543210"],
  ])("reads %s", (input, e164) => {
    expect(indianMobileE164(input)).toBe(e164);
  });

  it.each(["", "12345", "5876543210", "98765432101", "+1 415 555 0100", "abcdefghij"])(
    "rejects %s",
    (input) => {
      expect(indianMobileE164(input)).toBeNull();
    },
  );
});

describe("the pending reveal across sign-in", () => {
  afterEach(() => vi.unstubAllGlobals());

  function stubSessionStorage() {
    const data = new Map<string, string>();
    vi.stubGlobal("window", {
      sessionStorage: {
        getItem: (key: string) => data.get(key) ?? null,
        setItem: (key: string, value: string) => data.set(key, value),
        removeItem: (key: string) => data.delete(key),
      },
    });
    return data;
  }

  it("continues once, for the same listing, within 15 minutes", () => {
    stubSessionStorage();
    markPendingReveal("listing-1", "contact_card", 1_000);
    expect(takePendingReveal("listing-2", "contact_card", 2_000)).toBe(false);
    expect(takePendingReveal("listing-1", "contact_card", 2_000)).toBe(true);
    expect(takePendingReveal("listing-1", "contact_card", 3_000)).toBe(false);
  });

  it("continues on the surface the visitor pressed", () => {
    stubSessionStorage();
    markPendingReveal("listing-1", "sticky_bar", 1_000);
    expect(takePendingReveal("listing-1", "contact_card", 2_000)).toBe(false);
    expect(takePendingReveal("listing-1", "sticky_bar", 2_000)).toBe(true);
  });

  it("forgets a stale flag", () => {
    stubSessionStorage();
    markPendingReveal("listing-1", "contact_card", 0);
    expect(takePendingReveal("listing-1", "contact_card", 16 * 60 * 1000)).toBe(false);
  });

  it("stores nothing personal", () => {
    const data = stubSessionStorage();
    markPendingReveal("listing-1", "sticky_bar", 0);
    expect([...data.values()].join()).toBe('{"listingId":"listing-1","from":"sticky_bar","at":0}');
  });

  it("does nothing on the server", () => {
    expect(() => markPendingReveal("listing-1")).not.toThrow();
    expect(takePendingReveal("listing-1")).toBe(false);
  });
});

describe("signInHref", () => {
  it("returns to the listing after sign-in", () => {
    expect(signInHref("/properties/2-bhk-k7m2x9qa")).toBe(
      "/login?next=%2Fproperties%2F2-bhk-k7m2x9qa",
    );
  });
});

describe("mobile number fields (PM-SEEKER-07, UAT-015)", () => {
  it("hint in words, never a number that could be someone's", () => {
    expect(MOBILE_PLACEHOLDER).toBe("10-digit mobile number");
    const root = join(__dirname, "..");
    const fields = [
      "components/contact/lead-form.tsx",
      "components/contact/verify-phone.tsx",
      "app/login/page.tsx",
      "app/register/page.tsx",
      "app/forgot-password/page.tsx",
    ];
    for (const file of fields) {
      expect(readFileSync(join(root, file), "utf8"), file).toContain(
        "placeholder={MOBILE_PLACEHOLDER}",
      );
    }
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.tsx$/.test(name) && !/\.test\./.test(name)) {
          // A placeholder with five or more digits in a row (spaces allowed) reads as a number.
          if (/placeholder=["'{`][^"'`}]*\d(\s?\d){4}/.test(readFileSync(path, "utf8"))) {
            offenders.push(relative(root, path));
          }
        }
      }
    };
    walk(root);
    expect(offenders).toEqual([]);
  });
});
