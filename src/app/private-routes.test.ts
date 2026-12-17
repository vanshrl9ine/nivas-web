/// <reference types="vite/client" />
import { existsSync, readFileSync } from "node:fs";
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

describe("pages that read their query string (PM-ADMIN-SEO-01)", () => {
  // A prerendered page that calls useSearchParams ships an empty <main>
  // (BAILOUT_TO_CLIENT_SIDE_RENDERING) and the footer jumps when it fills.
  it.each(["login", "register", "reset-password", "compare"])(
    "/%s renders per request, so the server sends the whole page",
    (root) => {
      const layout = readFileSync(join(__dirname, root, "layout.tsx"), "utf8");
      expect(layout).toMatch(/import \{ connection \} from "next\/server";/);
      expect(layout).toMatch(/export default async function Layout[\s\S]*await connection\(\);/);
      const page = readFileSync(join(__dirname, root, "page.tsx"), "utf8");
      expect(page).toContain("useSearchParams");
      // A Suspense boundary here would stream the form in after the footer.
      expect(page).not.toMatch(/<Suspense/);
    },
  );
});
