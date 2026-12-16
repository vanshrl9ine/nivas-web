/// <reference types="vite/client" />
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

import { EVENT_NAMES } from "@/lib/analytics/events";
import { isPersonalKey } from "@/lib/analytics/pii";

import eventsSource from "./events.ts?raw";

/**
 * Launch analytics audit (FE2-26, F-36): the catalogue itself must not be able
 * to carry personal data or free text, and nothing in the app may send an event
 * the catalogue doesn't know.
 */

/** Every snake_case property name declared in events.ts: event names and params. */
const declaredKeys = [
  ...new Set([...eventsSource.matchAll(/^\s+([a-z][a-z0-9_]*)\??:/gm)].map((match) => match[1])),
];

/** The params alone: event names such as password_changed are not params. */
const declaredParams = declaredKeys.filter(
  (key) => !(EVENT_NAMES as readonly string[]).includes(key),
);

/** Params that by their nature hold what a person typed. */
const FREE_TEXT_KEYS = new Set([
  "q",
  "query",
  "search_term",
  "text",
  "comment",
  "comments",
  "description",
  "note",
  "notes",
  "body",
  "content",
  "title",
]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe("the analytics catalogue (FE2-26)", () => {
  it("is read from the source", () => {
    expect(declaredKeys).toEqual(expect.arrayContaining(["listing_id", "generate_lead"]));
    expect(declaredKeys.length).toBeGreaterThan(80);
  });

  it("declares no param named for personal data or secrets", () => {
    expect(declaredParams.filter(isPersonalKey)).toEqual([]);
  });

  it("declares no free-text param", () => {
    expect(declaredParams.filter((key) => FREE_TEXT_KEYS.has(key))).toEqual([]);
  });

  it("knows every event the app sends", () => {
    const src = join(__dirname, "..", "..");
    const unknown: string[] = [];
    for (const file of sourceFiles(src)) {
      const text = readFileSync(file, "utf8");
      for (const match of text.matchAll(/\btrack\(\s*["']([a-z_]+)["']/g)) {
        if (!(EVENT_NAMES as readonly string[]).includes(match[1])) {
          unknown.push(`${relative(src, file)}: ${match[1]}`);
        }
      }
    }
    expect(unknown).toEqual([]);
  });
});
