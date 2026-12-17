/// <reference types="vite/client" />
import { existsSync } from "node:fs";
import { join } from "node:path";

import type { Metadata } from "next";
import { describe, expect, it } from "vitest";

import { PRIVATE_ROUTE_ROOTS, isPrivatePath } from "@/lib/private-routes";
import { ROBOTS_NOINDEX_FOLLOW, ROBOTS_PRIVATE } from "@/lib/seo/metadata";

const layouts = import.meta.glob<{ metadata?: Metadata }>("./*/layout.tsx", { eager: true });

describe("private routes (FE2-02, tech-design §3.3)", () => {
  const present = PRIVATE_ROUTE_ROOTS.filter((root) => existsSync(join(__dirname, root)));

  it("covers the routes that exist today", () => {
    expect(present).toEqual(
      expect.arrayContaining([
        "login",
        "register",
        "dashboard",
        "shortlist",
        "saved-searches",
        "notifications",
      ]),
    );
  });

  it.each(present)("/%s has a layout that says noindex, nofollow", (root) => {
    const layout = layouts[`./${root}/layout.tsx`];
    expect(layout, `src/app/${root}/layout.tsx is missing`).toBeDefined();
    expect(layout.metadata?.robots).toEqual(ROBOTS_PRIVATE);
  });

  it("knows a private path when it sees one", () => {
    expect(isPrivatePath("/dashboard/orders/1")).toBe(true);
    expect(isPrivatePath("/login?next=/x")).toBe(true);
    expect(isPrivatePath("/Account")).toBe(true);
    expect(isPrivatePath("/search")).toBe(false);
    expect(isPrivatePath("/city/bengaluru")).toBe(false);
    expect(isPrivatePath("/loginx")).toBe(false);
  });
});

describe("/search", () => {
  it("is noindex, follow", async () => {
    const page = await import("./search/page");
    expect(page.metadata.robots).toEqual(ROBOTS_NOINDEX_FOLLOW);
  });
});

describe("/reset-password (B3-W1-7)", () => {
  it("sends no referrer, since the reset token is in its URL", () => {
    expect(layouts["./reset-password/layout.tsx"].metadata?.referrer).toBe("no-referrer");
  });
});
