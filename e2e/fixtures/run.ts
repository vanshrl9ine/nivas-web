import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

import type { AccountKey } from "./accounts";

/**
 * Run identity and test-data tagging (test-strategy §3.1).
 *
 * Every run has an id `YYYYMMDDHHmm-<4 hex>`, printed at the start. What a test
 * creates is tagged with it (accounts `e2e+<runId>-<role>@nivas.test`, listing
 * titles `E2E <runId> …`) and registered here with the request that removes it;
 * the global teardown replays those requests, and a cleanup failure fails the run.
 */

export const RUN_DIR = path.join(__dirname, "..", ".run");

export function newRunId(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp =
    `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}` +
    `${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}`;
  return `${stamp}-${crypto.randomBytes(2).toString("hex")}`;
}

/** The run id the global setup chose (workers inherit it through the environment). */
export function runId(): string {
  if (!process.env.E2E_RUN_ID) process.env.E2E_RUN_ID = newRunId();
  return process.env.E2E_RUN_ID;
}

/** `e2e+<runId>-<role>@nivas.test`: the reserved TLD, one pattern for cleanup. */
export function runEmail(role: string): string {
  return `e2e+${runId()}-${role.toLowerCase()}@nivas.test`;
}

/** `E2E <runId> <what>`: listing titles the cleanup script and the smoke guard recognise. */
export function runTitle(what: string): string {
  return `E2E ${runId()} ${what}`;
}

/** A request that undoes something a test created, replayed by the global teardown. */
export interface CleanupStep {
  /** What was created, for the teardown report ("listing 1f2e…"). */
  what: string;
  method: "DELETE" | "POST" | "PUT" | "PATCH";
  /** Path under the API origin, e.g. `/api/v1/properties/{id}/archive`. */
  path: string;
  /** Account whose token the step needs (key in fixtures/accounts.ts), if any. */
  as?: AccountKey;
  /** Or credentials of an account the run created: the teardown signs in with them first. */
  login?: { email: string; password: string };
  body?: unknown;
  /** Status codes that count as cleaned (default 2xx and 404). */
  okStatuses?: number[];
}

function registryFile(id = runId()): string {
  return path.join(RUN_DIR, `${id}.jsonl`);
}

/** Registers a cleanup step; safe from parallel workers (one appended line each). */
export function registerCleanup(step: CleanupStep): void {
  fs.mkdirSync(RUN_DIR, { recursive: true });
  fs.appendFileSync(registryFile(), `${JSON.stringify(step)}\n`);
}

export function readCleanup(id = runId()): CleanupStep[] {
  const file = registryFile(id);
  if (!fs.existsSync(file)) return [];
  return fs
    .readFileSync(file, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as CleanupStep);
}

export function clearCleanup(id = runId()): void {
  fs.rmSync(registryFile(id), { force: true });
}
