import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { UserResponse } from "@/lib/api/types";

vi.mock("@/lib/auth-context", () => ({ useAuth: () => ({ updateUser: () => {} }) }));

import { ContactSection, phoneButtons, phoneForm } from "./contact-section";

const owner = (phone: string | null, phoneVerified: boolean) =>
  ({ id: "u1", email: "o@example.com", emailVerified: true, phone, phoneVerified }) as UserResponse;

describe("verify the number on file (PM-SELLER-03)", () => {
  it("offers a one-click Verify this number first while the number is unverified", () => {
    expect(phoneButtons(owner("+919876500011", false))).toEqual([
      { mode: "verify", label: "Verify this number", primary: true },
      { mode: "change", label: "Change number", primary: false },
    ]);
    const markup = renderToStaticMarkup(
      createElement(ContactSection, { user: owner("+919876500011", false) }),
    );
    expect(markup).toContain("Verify this number");
    expect(markup.indexOf("Verify this number")).toBeLessThan(markup.indexOf("Change number"));
    expect(markup).not.toContain("Enter your new number");
  });

  it("prefills the number on file under 'Verify your number'", () => {
    expect(phoneForm(owner("+919876500011", false), "verify")).toEqual({
      title: "Verify your number",
      verifyLabel: "Verify number",
      initialPhone: "+919876500011",
      done: "Number verified",
    });
  });

  it("keeps Change number and Add a number as they were", () => {
    expect(phoneButtons(owner("+919876500011", true))).toEqual([
      { mode: "change", label: "Change number", primary: false },
    ]);
    expect(phoneButtons(owner(null, false))).toEqual([
      { mode: "change", label: "Add a number", primary: false },
    ]);
    expect(phoneForm(owner("+919876500011", true), "change")).toMatchObject({
      title: "Enter your new number",
      initialPhone: null,
    });
    expect(phoneForm(owner(null, false), "change").title).toBe("Add your mobile number");
  });
});
