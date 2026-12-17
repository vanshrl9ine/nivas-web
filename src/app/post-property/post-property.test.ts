import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { postListingSource } from "@/lib/post-listing-source";
import { STATIC_PAGES } from "@/lib/seo/static-pages";

import { FAQ, LIVE_DAYS, registerHref } from "./content";
import PostPropertyPage, { metadata } from "./page";

type Role = "OWNER" | "AGENT" | "SEEKER";
const auth = vi.hoisted(() => ({ current: { user: null as { role: Role } | null, loading: true, isOwner: false } }));

vi.mock("@/lib/auth-context", () => ({ useAuth: () => auth.current }));

afterEach(() => {
  auth.current = { user: null, loading: true, isOwner: false };
  vi.unstubAllEnvs();
});

function render(): string {
  return renderToStaticMarkup(createElement(PostPropertyPage));
}

function decode(text: string): string {
  return text
    .replace(/<[^>]+>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();
}

function jsonLd(html: string): { "@graph": Record<string, unknown>[] } {
  const scripts = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  expect(scripts).toHaveLength(1);
  return JSON.parse(scripts[0][1]);
}

function hrefs(html: string): string[] {
  return [...html.matchAll(/href="([^"]+)"/g)].map((match) => match[1].replace(/&amp;/g, "&"));
}

describe("/post-property (FE1-19)", () => {
  it("is indexable and self-canonical", () => {
    expect(metadata.alternates?.canonical).toMatch(/^https?:\/\/[^/]+\/post-property$/);
    expect(metadata.robots).toEqual({ index: true, follow: true });
    expect(metadata.openGraph?.url).toBe(metadata.alternates?.canonical);
  });

  it("is in the static sitemap", () => {
    expect(STATIC_PAGES.map((page) => page.path)).toContain("/post-property");
  });

  it("has a BreadcrumbList and a FAQPage equal to the visible FAQ", () => {
    const html = render();
    const nodes = jsonLd(html)["@graph"];
    const crumbs = nodes.find((node) => node["@type"] === "BreadcrumbList") as {
      itemListElement: { name: string; item?: string }[];
    };
    expect(crumbs.itemListElement.map((item) => item.name)).toEqual(["Home", "Post property free"]);
    expect(crumbs.itemListElement[1].item).toBeUndefined();

    const faq = nodes.find((node) => node["@type"] === "FAQPage") as {
      mainEntity: { name: string; acceptedAnswer: { text: string } }[];
    };
    const section = html.match(/<section data-faq[\s\S]*?<\/section>/)![0];
    const questions = [...section.matchAll(/<summary[^>]*>([\s\S]*?)<\/summary>/g)].map((m) => decode(m[1]));
    const answers = [...section.matchAll(/<\/summary><p[^>]*>([\s\S]*?)<\/p>/g)].map((m) => decode(m[1]));
    expect(questions.length).toBeGreaterThanOrEqual(3);
    expect(faq.mainEntity.map((entry) => entry.name)).toEqual(questions);
    expect(faq.mainEntity.map((entry) => entry.acceptedAnswer.text)).toEqual(answers);
  });

  it("answers the free quota, how long a listing stays live and how leads arrive", () => {
    const keys = FAQ.map((entry) => entry.key);
    expect(keys).toEqual(expect.arrayContaining(["free_quota", "listing_duration", "how_leads_arrive"]));
    expect(FAQ.find((entry) => entry.key === "listing_duration")!.answer).toContain(`${LIVE_DAYS} days`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("covers the free quota, three steps, a good listing, owner vs agent and masking", () => {
    const html = render();
    for (const heading of ["What&#x27;s free", "Three steps", "What a good listing needs", "Owner or agent", "How we protect your number"]) {
      expect(html).toContain(heading);
    }
    expect(hrefs(html)).toEqual(expect.arrayContaining(["/listing-policy", "/safety"]));
  });

  it("leaves the plans section out while paid plans are off", () => {
    vi.stubEnv("NEXT_PUBLIC_PAID_PLANS", "");
    const html = render();
    expect(html).not.toContain('data-section="plans"');
    expect(hrefs(html)).not.toContain("/dashboard/plans");
  });

  it("shows plans when paid plans are on", () => {
    vi.stubEnv("NEXT_PUBLIC_PAID_PLANS", "true");
    const html = render();
    expect(html).toContain('data-section="plans"');
    expect(hrefs(html)).toContain("/dashboard/plans");
  });

  it("sends a visitor to sign up with the role picked, then to the form marked post_property_page", () => {
    const links = hrefs(render()).filter((href) => href.startsWith("/register"));
    expect(links).toContain(registerHref("OWNER"));
    expect(links).toContain(registerHref("AGENT"));
    for (const role of ["OWNER", "AGENT"] as const) {
      const params = new URL(registerHref(role), "https://nivas.example").searchParams;
      expect(params.get("role")).toBe(role);
      const next = params.get("next")!;
      expect(next.startsWith("/dashboard/listings/new?")).toBe(true);
      expect(postListingSource(new URL(next, "https://nivas.example").search)).toBe("post_property_page");
    }
  });

  it("sends a signed-in seller straight to the form", () => {
    auth.current = { user: { role: "AGENT" }, loading: false, isOwner: true };
    const links = hrefs(render());
    expect(links).toContain("/dashboard/listings/new?source=post_property_page");
    expect(links.some((href) => href.startsWith("/register"))).toBe(false);
  });

  it("tells a signed-in home seeker why there is no form link", () => {
    auth.current = { user: { role: "SEEKER" }, loading: false, isOwner: false };
    const html = render();
    expect(html).toContain('data-post-cta="seeker"');
    expect(hrefs(html).some((href) => href.startsWith("/register") || href.startsWith("/dashboard/listings"))).toBe(
      false,
    );
  });
});
