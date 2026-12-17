import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ user: null, loading: false, logout: vi.fn(), isOwner: false }),
}));

import { roleLabel, SiteHeader } from "./site-header";

describe("SiteHeader, signed out", () => {
  it("sends Post property — free to the post-property page (F-34)", () => {
    const markup = renderToStaticMarkup(createElement(SiteHeader));
    expect(markup).toMatch(
      /<a[^>]*href="\/post-property"[^>]*>(?:(?!<\/a>)[\s\S])*Post property — free/,
    );
    expect(markup).not.toContain('href="/register?role=OWNER"');
  });
});

describe("account menu role (PM-SELLER-09)", () => {
  it("names the role in words, never the raw enum", () => {
    expect(roleLabel("OWNER")).toBe("Owner");
    expect(roleLabel("AGENT")).toBe("Agent");
    expect(roleLabel("SEEKER")).toBe("Home seeker");
    expect(roleLabel("ADMIN")).toBe("Nivas admin");
    expect(roleLabel("SOMETHING_NEW")).toBe("Account");
  });
});
