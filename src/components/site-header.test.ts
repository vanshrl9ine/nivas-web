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

import { SiteHeader } from "./site-header";

describe("SiteHeader, signed out", () => {
  it("sends Post property — free to the post-property page (F-34)", () => {
    const markup = renderToStaticMarkup(createElement(SiteHeader));
    expect(markup).toMatch(
      /<a[^>]*href="\/post-property"[^>]*>(?:(?!<\/a>)[\s\S])*Post property — free/,
    );
    expect(markup).not.toContain('href="/register?role=OWNER"');
  });
});
