#!/usr/bin/env node
// Lists the e2e checks still waiting on an open item (e2e/pending.json), grouped by item, and checks the file.
//   npm run e2e:pending                  all, with owner and priority
//   npm run e2e:pending -- W1-FE1-1      one item
//   npm run e2e:pending -- --check       fail on a line without an allowed id, an owner or a priority, or
//                                        that names no real check (DEC-75 b); CI runs this first
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { itemsOf, lineProblems, linesOf } from "./pending-rules.mjs";

const E2E = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const entries = linesOf(JSON.parse(fs.readFileSync(path.join(E2E, "pending.json"), "utf8")));

/** Check ids the suites define: `check("<id>"` in any spec, plus the scripted checks. */
function knownChecks() {
  const ids = new Set(["ci.no-checkout"]);
  for (const entry of fs.readdirSync(E2E, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".spec.ts")) continue;
    const text = fs.readFileSync(path.join(entry.parentPath, entry.name), "utf8");
    for (const m of text.matchAll(/check\(\s*"([^"]+)"/g)) ids.add(m[1]);
  }
  return ids;
}

if (process.argv.includes("--check")) {
  const known = knownChecks();
  const problems = entries.flatMap(([id, entry]) => [
    ...lineProblems(id, entry),
    ...(known.has(id) ? [] : [`"${id}": no such check in e2e/**/*.spec.ts`]),
  ]);
  if (problems.length) {
    console.error(`e2e/pending.json: ${problems.length} problem(s) (DEC-75)\n  ${problems.join("\n  ")}`);
    process.exit(1);
  }
  console.log(`e2e/pending.json: ${entries.length} line(s), all valid (DEC-75)`);
  process.exit(0);
}

const only = process.argv[2];
const byItem = new Map();
for (const [id, { ticket, owner, priority, note }] of entries) {
  if (only && !itemsOf(ticket).includes(only)) continue;
  if (!byItem.has(ticket)) byItem.set(ticket, []);
  byItem.get(ticket).push(`${id} [${priority} ${owner}] — ${note}`);
}
let total = 0;
for (const [ticket, rows] of [...byItem.entries()].sort(([a], [b]) => a.localeCompare(b))) {
  console.log(`${ticket} (${rows.length})`);
  for (const row of rows.sort()) console.log(`  ${row}`);
  total += rows.length;
}
console.log(`${total} pending check(s)${only ? ` for ${only}` : ""}`);
