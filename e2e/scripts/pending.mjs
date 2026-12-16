#!/usr/bin/env node
// Lists the e2e checks still waiting on a ticket (e2e/pending.json), grouped by ticket.
//   npm run e2e:pending            all
//   npm run e2e:pending -- FE1-04  one ticket
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "pending.json");
const entries = Object.entries(JSON.parse(fs.readFileSync(file, "utf8"))).filter(([id]) => !id.startsWith("$"));
const only = process.argv[2];
const byTicket = new Map();
for (const [id, { ticket, note }] of entries) {
  if (only && !ticket.split(/[ ,+]+/).includes(only)) continue;
  if (!byTicket.has(ticket)) byTicket.set(ticket, []);
  byTicket.get(ticket).push(`${id} — ${note}`);
}
let total = 0;
for (const [ticket, rows] of [...byTicket.entries()].sort(([a], [b]) => a.localeCompare(b))) {
  console.log(`${ticket} (${rows.length})`);
  for (const row of rows.sort()) console.log(`  ${row}`);
  total += rows.length;
}
console.log(`${total} pending check(s)${only ? ` for ${only}` : ""}`);
