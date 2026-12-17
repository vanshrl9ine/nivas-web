import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ContactRevealResponse } from "@/lib/api/types";

import { openContactLink } from "./open-link-button";
import { RevealResult } from "./reveal-result";

/**
 * W2-GATE-6: GA4 enhanced measurement records the URL of every outbound link
 * clicked, so a phone number may never sit in an anchor's href. These checks
 * cover the reveal result as rendered and every source file in the app.
 */

const result: ContactRevealResponse = {
  phone: "+919845012345",
  displayPhone: "+91 98450 12345",
  whatsappUrl: "https://wa.me/919845012345",
  seller: { displayName: "Priya S.", type: "OWNER" },
  address: null,
  revealedAt: "2026-12-16T10:00:00Z",
};

/** Every href in the markup that carries a phone-like run of digits or a call/chat scheme. */
function phoneHrefs(markup: string): string[] {
  return [...markup.matchAll(/href="([^"]*)"/g)]
    .map((match) => match[1])
    .filter((href) =>
      /tel:|sms:|wa\.me|whatsapp|\d{10}/i.test(href.replace(/[\s().+-]/g, "")),
    );
}

describe("RevealResult", () => {
  it("shows the number with call and WhatsApp buttons, and no anchor carries it", () => {
    const markup = renderToStaticMarkup(
      createElement(RevealResult, { result }),
    );
    expect(markup).toContain("+91 98450 12345");
    expect(markup).toMatch(/<button[^>]*type="button"[^>]*>[\s\S]*WhatsApp/);
    expect(phoneHrefs(markup)).toEqual([]);
    expect(markup).not.toContain("wa.me");
    expect(markup).not.toContain("tel:");
    expect(markup).toContain('data-contact-action="call"');
    expect(markup).toContain('data-contact-action="whatsapp"');
  });
});

describe("openContactLink", () => {
  afterEach(() => vi.unstubAllGlobals());

  function stubWindow() {
    const open = vi.fn();
    const assign = vi.fn();
    vi.stubGlobal("window", { open, location: { assign } });
    return { open, assign };
  }

  it("opens WhatsApp in a new tab with no opener", () => {
    const { open, assign } = stubWindow();
    openContactLink("https://wa.me/919845012345");
    expect(open).toHaveBeenCalledWith(
      "https://wa.me/919845012345",
      "_blank",
      "noopener,noreferrer",
    );
    expect(assign).not.toHaveBeenCalled();
  });

  it("hands tel: and mailto: to the device in place", () => {
    const { open, assign } = stubWindow();
    openContactLink("tel:+919845012345");
    openContactLink("mailto:buyer@example.com");
    expect(assign.mock.calls).toEqual([
      ["tel:+919845012345"],
      ["mailto:buyer@example.com"],
    ]);
    expect(open).not.toHaveBeenCalled();
  });

  it("ignores any other scheme", () => {
    const { open, assign } = stubWindow();
    openContactLink("javascript:alert(1)");
    openContactLink("http://wa.me/919845012345");
    expect(open).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
  });
});

describe("source", () => {
  const SRC = join(__dirname, "../..");
  // Fixed company mailboxes (privacy@, grievance@) are not personal data.
  const COMPANY_MAILTO = new Set([
    "app/account/account-view.tsx",
    "components/legal/legal-page.tsx",
  ]);
  // The share button's WhatsApp link is `wa.me/?text=` (headline + page URL) and never names a number;
  // the separate test below pins that.
  const SHARE_LINKS = new Set(["components/share/share-button.tsx"]);

  function files(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return files(path);
      return /\.tsx$/.test(name) && !/\.test\./.test(name) ? [path] : [];
    });
  }

  it("puts no phone, WhatsApp or personal mail link in an href", () => {
    const offenders: string[] = [];
    for (const path of files(SRC)) {
      const rel = relative(SRC, path).split("\\").join("/");
      const source = readFileSync(path, "utf8");
      if (/href=\{`(tel|sms):/.test(source))
        offenders.push(`${rel}: tel/sms href`);
      if (
        /href=\{[^}]*(whatsapp|wa\.me)/i.test(source) &&
        !SHARE_LINKS.has(rel)
      ) {
        offenders.push(`${rel}: WhatsApp href`);
      }
      if (/href=\{`mailto:/.test(source) && !COMPANY_MAILTO.has(rel)) {
        offenders.push(`${rel}: mailto href`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("share links", () => {
  it("share to WhatsApp without naming any number", async () => {
    const { whatsappHref } = await import("@/components/share/share-url");
    const href = whatsappHref(
      "2 BHK flat for rent in Koramangala",
      "https://nivas.example/properties/x-h2kdp001",
    );
    expect(href.startsWith("https://wa.me/?text=")).toBe(true);
    expect(href).not.toMatch(/wa\.me\/\d/);
  });
});
