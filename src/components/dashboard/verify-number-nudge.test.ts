import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { UserResponse } from "@/lib/api/types";

let user: Partial<UserResponse> | null = null;
vi.mock("@/lib/auth-context", () => ({ useAuth: () => ({ user, loading: false }) }));

import { needsNumberNudge, VerifyNumberNudge } from "./verify-number-nudge";

beforeEach(() => {
  user = null;
});

describe("VerifyNumberNudge (DEC-64 d)", () => {
  it("asks a seller with an unverified number to verify it, linking to the account page", () => {
    user = { id: "u1", role: "OWNER", phone: "+919812345678", phoneVerified: false };
    const markup = renderToStaticMarkup(createElement(VerifyNumberNudge));
    expect(markup).toContain("Verify your number so buyers can call you");
    expect(markup).toContain('href="/account#contact"');
  });

  it("says nothing once the number is verified, or to nobody", () => {
    user = { id: "u1", role: "OWNER", phoneVerified: true };
    expect(renderToStaticMarkup(createElement(VerifyNumberNudge))).toBe("");
    user = null;
    expect(renderToStaticMarkup(createElement(VerifyNumberNudge))).toBe("");
  });

  it("nudges whoever has no verified phone, with or without a number on file", () => {
    expect(needsNumberNudge({ phoneVerified: false })).toBe(true);
    expect(needsNumberNudge({ phoneVerified: true })).toBe(false);
    expect(needsNumberNudge(null)).toBe(false);
  });
});
