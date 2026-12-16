import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { LEGAL_DOCUMENTS } from "@/lib/legal/documents";
import { SAFETY } from "@/lib/safety";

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

  it("lists every page built with legalMetadata, and every registry page (W1-FE1-3)", () => {
    const listed = new Set(STATIC_PAGES.map((page) => page.path));
    const pages = pageFiles(APP).filter((file) => readFileSync(file, "utf8").includes("legalMetadata("));
    expect(pages.length).toBeGreaterThanOrEqual(9);
    for (const file of pages) {
      const segments = file.slice(APP.length + 1).split("/").slice(0, -1);
      const route = "/" + segments.filter((segment) => !/^\(.+\)$/.test(segment)).join("/");
      expect(listed.has(route), route).toBe(true);
    }
    for (const doc of [...LEGAL_DOCUMENTS, SAFETY]) expect(listed.has(doc.path), doc.path).toBe(true);
    expect(listed.has("/post-property")).toBe(true);
  });
});

function pageFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return pageFiles(path);
    return name === "page.tsx" ? [path] : [];
  });
}
