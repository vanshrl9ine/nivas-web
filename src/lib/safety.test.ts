import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import SafetyPage, { metadata } from "@/app/safety/page";
import { SafetyLink } from "@/components/safety-link";
import { DRAFT_NOTICE, LEGAL_DOCUMENTS } from "@/lib/legal/documents";
import { ROBOTS_INDEX } from "@/lib/seo/metadata";
import { canonicalUrl } from "@/lib/seo/urls";

import { SAFETY } from "./safety";

describe("/safety (F-29)", () => {
  it("is indexable and self-canonical", () => {
    expect(metadata.robots).toEqual(ROBOTS_INDEX);
    expect(metadata.alternates?.canonical).toBe(canonicalUrl("/safety"));
    expect((metadata.description ?? "").length).toBeLessThanOrEqual(155);
  });

  it("renders the advice with a BreadcrumbList and no draft notice", () => {
    const markup = renderToStaticMarkup(createElement(SafetyPage));
    expect(markup).toContain('"@type":"BreadcrumbList"');
    expect(markup).toContain("<h1");
    expect(markup).toContain("Never pay a token");
    expect(markup).toContain("police verification");
    expect(markup).toContain("RERA");
    expect(markup).not.toMatch(/DRAFT/);
  });

  it("is advice, not a legal page, so counsel's approval never makes it a draft", () => {
    expect(LEGAL_DOCUMENTS.map((doc) => doc.path)).not.toContain(SAFETY.path);
    expect(process.env.NIVAS_LEGAL_APPROVED_ON).toBeUndefined();
    expect(renderToStaticMarkup(createElement(SafetyPage))).not.toContain(DRAFT_NOTICE);
  });

  it("links every safety line to /safety", () => {
    expect(renderToStaticMarkup(createElement(SafetyLink, { from: "reveal" }))).toMatch(
      /<a[^>]*href="\/safety"[^>]*>Safety tips<\/a>/,
    );
  });
});
