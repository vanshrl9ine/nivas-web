import fs from "node:fs";
import path from "node:path";

import { STRICT } from "../env";
import { lineProblems, linesOf } from "../scripts/pending-rules.mjs";

/**
 * Pending checks: checks whose feature has not merged yet (proposed by qa2 as
 * DEC-32, mirroring qa1's DEC-27 for the contract checks).
 *
 * - Every check runs on every run. A check listed in `e2e/pending.json` with the
 *   ticket it waits on reports PENDING (with its failure) instead of failing,
 *   so the default run stays green and the list of what is still missing is
 *   visible: in the test title, in the summary the pending reporter prints and
 *   in `npm run e2e:pending`.
 * - A listed check that passes reports FIXED and fails the run until its line
 *   is deleted (DEC-75 a), so no line outlives its fix.
 * - A line names an open item (ticket, review finding or filed defect), its
 *   owner lane and a priority (DEC-75 b; e2e/scripts/pending-rules.mjs). Never
 *   for a regression (DEC-75 c). `E2E_STRICT=1` (release candidate) fails
 *   PENDING checks like any other.
 */

export interface PendingEntry {
  /** The open item(s) the check waits on: ticket, review finding or filed defect ids (DEC-75 b), e.g. "W1-FE1-1". */
  ticket: string;
  /** The lane that fixes it. */
  owner: string;
  /** P0, P1 or P2 (test-strategy 6.2). */
  priority: string;
  /** What is missing, in a few words. */
  note?: string;
}

export const PENDING_FILE = path.join(__dirname, "..", "pending.json");

let cache: Record<string, PendingEntry> | null = null;

export function pendingChecks(): Record<string, PendingEntry> {
  if (!cache) {
    const raw = JSON.parse(fs.readFileSync(PENDING_FILE, "utf8")) as Record<string, unknown>;
    const problems = linesOf(raw).flatMap(([id, value]) => lineProblems(id, value));
    if (problems.length) throw new Error(`e2e/pending.json (DEC-75):\n  ${problems.join("\n  ")}`);
    cache = Object.fromEntries(linesOf(raw)) as Record<string, PendingEntry>;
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
