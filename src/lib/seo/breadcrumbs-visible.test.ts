import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Structured data must match what the page shows (UAT-108, qa2 W2-QA2-FE1-2):
 * every page or component that emits a BreadcrumbList (`breadcrumbs(` or a
 * listing graph with crumbs) also renders the visible trail.
 */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx$/.test(name) && !/\.test\./.test(name) ? [path] : [];
  });
}

const EMITTERS = /\bbreadcrumbs\(|\blistingGraph\(/;
const VISIBLE = /<Breadcrumbs\b|aria-label="Breadcrumb"/;
// The helpers themselves: the component and the JSON-LD script.
const HELPERS = ["src/components/listing/breadcrumbs.tsx", "src/components/seo/json-ld.tsx"];

describe("BreadcrumbList has a visible trail", () => {
  it("on every page that emits one", () => {
    const root = process.cwd();
    const files = [...sources(join(root, "src/app")), ...sources(join(root, "src/components"))]
      .map((file) => file.slice(root.length + 1))
      .filter((file) => !HELPERS.includes(file))
      .filter((file) => EMITTERS.test(readFileSync(join(root, file), "utf8")));
    expect(files).toEqual(expect.arrayContaining(["src/app/city/[city]/page.tsx", "src/app/post-property/page.tsx"]));
    for (const file of files) expect(VISIBLE.test(readFileSync(join(root, file), "utf8")), file).toBe(true);
  });
});
