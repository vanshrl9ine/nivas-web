import { describe, expect, it } from "vitest";

import { channelColumns } from "@/lib/account";
import { whatsappEnabled } from "@/lib/whatsapp";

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
