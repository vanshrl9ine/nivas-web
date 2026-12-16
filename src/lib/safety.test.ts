import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import SafetyPage, { metadata } from "@/app/safety/page";
import { SafetyLink } from "@/components/safety-link";
import { ROBOTS_INDEX } from "@/lib/seo/metadata";
import { absoluteUrl } from "@/lib/seo/urls";

import { SAFETY } from "./safety";

describe("/safety (F-29)", () => {
  it("is indexable and self-canonical", () => {
    expect(metadata.robots).toEqual(ROBOTS_INDEX);
    // pageMetadata makes canonicals absolute on the site URL (fe1, FE1-01).
    expect(metadata.alternates?.canonical).toBe(absoluteUrl("/safety"));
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

  it("is never marked as a draft legal page", () => {
    expect(SAFETY.draft).toBe(false);
  });

  it("links every safety line to /safety", () => {
    expect(renderToStaticMarkup(createElement(SafetyLink, { from: "reveal" }))).toMatch(
      /<a[^>]*href="\/safety"[^>]*>Safety tips<\/a>/,
    );
  });
});
