import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { roleFromQuery } from "@/components/auth/consent-line";
import { ConsentLine } from "@/components/auth/consent-line";
import { footerCityLinks, SiteFooter } from "@/components/site-footer";
import { LEGAL_PLACEHOLDERS, legalConfig, mailbox } from "@/lib/legal/company";
import { DRAFT_NOTICE, draftLegalPages, GRIEVANCE, LEGAL_DOCUMENTS } from "@/lib/legal/documents";
import { resetErrorMessage, sentMessage } from "@/lib/password-reset";
import { ApiError } from "@/lib/api/client";

import { LegalPage, legalMetadata } from "./legal-page";

const DRAFT_CONFIG = legalConfig({});

const LEGAL_PATHS = [
  "/privacy",
  "/terms",
  "/listing-policy",
  "/refunds",
  "/cookies",
  "/grievance",
  "/contact",
  "/about",
];

describe("legal and company pages (FE2-09)", () => {
  it("has every page the ticket lists, once", () => {
    expect(LEGAL_DOCUMENTS.map((doc) => doc.path).sort()).toEqual([...LEGAL_PATHS].sort());
  });

  it("is indexable and self-canonical with a short description", () => {
    for (const doc of LEGAL_DOCUMENTS) {
      const metadata = legalMetadata(doc);
      expect(metadata.robots).toEqual({ index: true, follow: true });
      expect(String(metadata.alternates?.canonical)).toMatch(new RegExp(`${doc.path}$`));
      expect(doc.description.length).toBeLessThanOrEqual(155);
    }
  });

  it("shows one h1, the breadcrumb and the DRAFT notice while the page is a draft", () => {
    for (const doc of LEGAL_DOCUMENTS) {
      const markup = renderToStaticMarkup(createElement(LegalPage, { doc, legal: DRAFT_CONFIG }));
      expect(markup.match(/<h1/g)).toHaveLength(1);
      expect(markup).toContain('"@type":"BreadcrumbList"');
      expect(markup.includes(DRAFT_NOTICE)).toBe(doc.draft);
      const signedOff = renderToStaticMarkup(
        createElement(LegalPage, { doc: { ...doc, draft: false }, legal: DRAFT_CONFIG }),
      );
      expect(signedOff).not.toContain(DRAFT_NOTICE);
    }
  });

  it("lists every draft for the release check (DEC-09)", () => {
    expect(draftLegalPages().sort()).toEqual(
      LEGAL_DOCUMENTS.filter((doc) => doc.draft)
        .map((doc) => doc.path)
        .sort(),
    );
  });

  it("gives the grievance officer, a mailto and the 24 h / 15 day timelines", () => {
    const markup = renderToStaticMarkup(
      createElement(LegalPage, { doc: GRIEVANCE, legal: DRAFT_CONFIG }),
    );
    expect(markup).toContain(`href="mailto:${mailbox("grievance", DRAFT_CONFIG)}"`);
    expect(markup).toContain(LEGAL_PLACEHOLDERS.grievanceOfficer);
    expect(markup).toContain("Grievance Officer");
    expect(markup).toContain("within 24 hours");
    expect(markup).toContain("within 15 days");
  });
});

describe("SiteFooter (FE2-09)", () => {
  const markup = renderToStaticMarkup(createElement(SiteFooter));

  it("links every legal page, safety and Post property free", () => {
    for (const path of [...LEGAL_PATHS, "/safety", "/post-property"]) {
      expect(markup).toContain(`href="${path}"`);
    }
    expect(markup).toContain("Post property free");
  });

  it("links rent and buy landings for launch cities", () => {
    const links = footerCityLinks();
    expect(links.length).toBeGreaterThan(0);
    expect(links.some((link) => link.href.startsWith("/rent/"))).toBe(true);
    expect(links.some((link) => link.href.startsWith("/buy/"))).toBe(true);
    for (const link of links) expect(markup).toContain(`href="${link.href}"`);
  });
});

describe("sign-up and sign-in details (FE2-09)", () => {
  it("links the terms and the privacy policy in the consent line", () => {
    const markup = renderToStaticMarkup(
      createElement(ConsentLine, { action: "creating an account" }),
    );
    expect(markup).toContain("By creating an account, you agree to the");
    expect(markup).toContain('href="/terms"');
    expect(markup).toContain('href="/privacy"');
  });

  it("takes OWNER or AGENT from ?role= and nothing else", () => {
    expect(roleFromQuery("AGENT")).toBe("AGENT");
    expect(roleFromQuery("OWNER")).toBe("OWNER");
    expect(roleFromQuery("ADMIN")).toBe("SEEKER");
    expect(roleFromQuery(null)).toBe("SEEKER");
  });

  it("says the same thing whether or not an account matched", () => {
    expect(sentMessage("email")).toMatch(/^If an account uses that email/);
    expect(sentMessage("phone")).toMatch(/^If an account uses that number/);
  });

  it("explains a bad or expired token and a rate limit", () => {
    expect(resetErrorMessage(new ApiError({ status: 400, code: "invalid_token" }))).toMatch(
      /expired/,
    );
    expect(resetErrorMessage(new ApiError({ status: 429, code: "rate_limited" }))).toMatch(
      /Too many attempts/,
    );
  });
});
