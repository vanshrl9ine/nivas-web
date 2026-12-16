import fs from "node:fs";
import path from "node:path";

import { STRICT } from "../env";

/**
 * Pending checks: checks whose feature has not merged yet (proposed by qa2 as
 * DEC-31, mirroring qa1's DEC-27 for the contract checks).
 *
 * - Every check runs on every run. A check listed in `e2e/pending.json` with the
 *   ticket it waits on reports PENDING (with its failure) instead of failing,
 *   so the default run stays green and the list of what is still missing is
 *   visible: in the test title, in the summary the pending reporter prints and
 *   in `npm run e2e:pending`.
 * - A listed check that passes reports FIXED; qa2 deletes its line in the next
 *   change (the merging lane cannot edit e2e/**).
 * - Lines are only ever added for features that have not shipped, never to
 *   hide a regression. `E2E_STRICT=1` (release candidate) fails PENDING checks
 *   like any other.
 */

export interface PendingEntry {
  /** The ticket(s) the check waits on, e.g. "FE1-04". */
  ticket: string;
  /** What is missing, in a few words. */
  note: string;
}

export const PENDING_FILE = path.join(__dirname, "..", "pending.json");

let cache: Record<string, PendingEntry> | null = null;

export function pendingChecks(): Record<string, PendingEntry> {
  if (!cache) {
    const raw = JSON.parse(fs.readFileSync(PENDING_FILE, "utf8")) as Record<string, PendingEntry | string>;
    cache = {};
    for (const [id, value] of Object.entries(raw)) {
      if (id.startsWith("$")) continue; // "$comment" and friends
      if (typeof value !== "object" || !value || typeof value.ticket !== "string") {
        throw new Error(`e2e/pending.json: "${id}" needs {"ticket", "note"}`);
      }
      cache[id] = value;
    }
  }
  return cache;
}

export function pendingFor(id: string): PendingEntry | undefined {
  return pendingChecks()[id];
}

/** Annotation types the pending reporter reads. */
export const ANNOTATION = {
  check: "check",
  pending: "pending",
  pendingFailure: "pending-failure",
  fixed: "fixed",
} as const;

/** The first lines of an error, without ANSI colours, for the summary. */
export function summarizeError(error: unknown, lines = 6): string {
  const text = error instanceof Error ? (error.message || String(error)) : String(error);
  const plain = text.replace(/\u001b\[[0-9;]*m/g, "");
  // A check's message is "expect(received).toEqual(expected)" plus a diff of
  // the problems list: keep the problems, drop the diff furniture.
  const problems = plain
    .split("\n")
    .map((l) => /^\+\s+"(.*)",?$/.exec(l.trim())?.[1])
    .filter((l): l is string => Boolean(l))
    .map((l) => l.replace(/\\"/g, '"'));
  const kept = problems.length ? problems : plain.split("\n").filter((l) => l.trim());
  return kept.slice(0, lines).join("\n");
}

export { STRICT };
