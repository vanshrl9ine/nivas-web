import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { STATIC_PAGES } from "./static-pages";

const APP = join(process.cwd(), "src/app");

/** `src/app{path}/page.tsx`, also inside route groups like `(legal)`. */
function hasPage(path: string): boolean {
  const segments = path === "/" ? [] : path.slice(1).split("/");
  const groups = ["", ...readdirSync(APP).filter((name) => /^\(.+\)$/.test(name))];
  return groups.some((group) => existsSync(join(APP, group, ...segments, "page.tsx")));
}

describe("STATIC_PAGES", () => {
  it("lists only pages that exist, once each, as canonical paths", () => {
    const paths = STATIC_PAGES.map((page) => page.path);
    expect(new Set(paths).size).toBe(paths.length);
    for (const path of paths) {
      expect(path).toMatch(/^\/([a-z0-9-]+(\/[a-z0-9-]+)*)?$/);
      expect(hasPage(path), path).toBe(true);
    }
  });

  it("includes fe2's legal and safety pages", () => {
    expect(STATIC_PAGES.map((page) => page.path)).toEqual(
      expect.arrayContaining(["/about", "/contact", "/safety", "/terms", "/privacy", "/grievance"]),
    );
  });
});
