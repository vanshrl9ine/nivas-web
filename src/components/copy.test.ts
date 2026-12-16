/**
 * FE2-08 (T-12): no technology or developer words in anything a visitor or
 * seller reads. Scans the string literals and JSX text of every component and
 * page (comments and identifiers are code, not copy).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const ROOTS = ["src/app", "src/components"];

/**
 * fe1's files (backlog §1 ownership) are checked on fe1's branch; this test
 * guards fe2's. Root layout's old description is already gone on fe1's branch.
 */
const FE1_OWNED = [
  /^src\/app\/(layout|page)\.tsx$/,
  /^src\/app\/(properties|city|rent|buy|post-property|compare|r|sitemap\.xml|sitemaps)\//,
  /^src\/components\/(property-card|pager)\.tsx$/,
  /^src\/components\/(city|landing|seo|share|discovery|map)\//,
  /^src\/components\/listing\/(?!close-listing-dialog|expiry-note|listing-quality-card|use-listing-actions)/,
];
const FORBIDDEN =
  /\b(elasticsearch|postgres|webhook|mock|provider|sandbox|stub|payload|pipeline|the API enforces|backend|endpoint|API)\b/i;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    if (FE1_OWNED.some((pattern) => pattern.test(path))) return [];
    return /\.tsx$/.test(name) && !/\.test\./.test(name) ? [path] : [];
  });
}

/** The visible copy of a TSX file: string literals and JSX text, comments removed. */
export function copyOf(source: string): string[] {
  const code = source
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/\s\/\/[^\n"'`]*$/gm, "")
    .replace(/^import .*$/gm, "");
  const literals = [...code.matchAll(/"([^"\n]*)"|'([^'\n]*)'|`([^`]*)`/g)].map(
    (match) => match[1] ?? match[2] ?? match[3] ?? "",
  );
  const text = [...code.matchAll(/>([^<>{}]+)</g)].map((match) => match[1]);
  return (
    [...literals, ...text]
      .map((value) => value.trim())
      // Class lists, paths, ids and other machine strings are not copy.
      .filter(
        (value) =>
          (/\s/.test(value) &&
            !/^[\w\-:/[\]().,%#&=*!@>~+|]+(\s+[\w\-:/[\]().,%#&=*!@>~+|]+)*$/.test(value)) ||
          /[A-Z][a-z]+ [a-z]/.test(value),
      )
  );
}

describe("user-facing copy (FE2-08, T-12)", () => {
  it("finds the forbidden words in copy but not in code", () => {
    expect(copyOf("const payload = 1;\nreturn <p>Hello there</p>;")).toEqual(["Hello there"]);
    expect(copyOf("<p>Sent by the payment provider today</p>").join()).toMatch(FORBIDDEN);
    expect(copyOf("// the webhook arrives later\n<p>Your order</p>").join()).not.toMatch(FORBIDDEN);
  });

  it("has no technology or developer words in fe2's pages and components", () => {
    const offenders = ROOTS.flatMap(files).flatMap((file) =>
      copyOf(readFileSync(file, "utf8"))
        .filter((value) => FORBIDDEN.test(value))
        .map((value) => `${file}: ${value}`),
    );
    expect(offenders).toEqual([]);
  });
});
