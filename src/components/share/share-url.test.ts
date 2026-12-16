import { describe, expect, it } from "vitest";

import { emailHref, shareUrl, whatsappHref } from "./share-url";

describe("share links (FE1-15)", () => {
  const canonical = "https://nivas.example/properties/2-bhk-apartment-for-rent-in-koramangala-bengaluru-b1r2k0a1";

  it("adds utm_source=share and the channel to the canonical", () => {
    expect(shareUrl(canonical, "copy")).toBe(`${canonical}?utm_source=share&utm_medium=copy`);
    expect(shareUrl("https://nivas.example/rent/flats-in-pune?page=2", "web_share")).toBe(
      "https://nivas.example/rent/flats-in-pune?page=2&utm_source=share&utm_medium=web_share",
    );
  });

  it("replaces UTMs the page was opened with", () => {
    expect(shareUrl(`${canonical}?utm_source=email&utm_campaign=x`, "whatsapp")).toBe(
      `${canonical}?utm_source=share&utm_medium=whatsapp`,
    );
  });

  it("builds WhatsApp and email links with the channel's URL", () => {
    expect(whatsappHref("2 BHK", canonical)).toBe(
      `https://wa.me/?text=${encodeURIComponent(`2 BHK ${canonical}?utm_source=share&utm_medium=whatsapp`)}`,
    );
    const mail = emailHref("2 BHK", canonical);
    expect(mail.startsWith("mailto:?subject=2%20BHK&body=")).toBe(true);
    expect(decodeURIComponent(mail)).toContain("utm_medium=email");
  });
});
