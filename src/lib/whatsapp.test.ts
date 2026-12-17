import { describe, expect, it } from "vitest";

import { channelColumns } from "@/lib/account";
import { ApiError } from "@/lib/api/client";
import { WHATSAPP_UNAVAILABLE, whatsappEnabled, whatsappFallback } from "@/lib/whatsapp";

describe("WhatsApp channel (FE2-28)", () => {
  it("is off unless the flag is on", () => {
    expect(whatsappEnabled(undefined)).toBe(false);
    expect(whatsappEnabled("")).toBe(false);
    expect(whatsappEnabled("false")).toBe(false);
    expect(whatsappEnabled("true")).toBe(true);
  });

  it("adds a WhatsApp column only when on", () => {
    expect(channelColumns(false).map((column) => column.key)).toEqual(["email", "inApp", "sms"]);
    expect(channelColumns(true).map((column) => column.key)).toEqual([
      "email",
      "inApp",
      "sms",
      "whatsapp",
    ]);
  });
});

describe("code by WhatsApp (BE3-20)", () => {
  it("falls back to SMS on 400 channel_unavailable", () => {
    const off = new ApiError({
      status: 400,
      code: "channel_unavailable",
      detail: "Get the code by SMS instead.",
    });
    expect(whatsappFallback(off)).toEqual({ channel: "SMS", message: WHATSAPP_UNAVAILABLE });
  });

  it("leaves other errors to the usual message", () => {
    expect(
      whatsappFallback(new ApiError({ status: 429, code: "destination_limited", detail: "Wait" })),
    ).toBeNull();
    expect(whatsappFallback(new Error("network"))).toBeNull();
  });
});
