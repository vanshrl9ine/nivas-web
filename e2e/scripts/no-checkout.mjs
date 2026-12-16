#!/usr/bin/env node
// QA2-E (UAT-178, CI part): a build with NEXT_PUBLIC_PAID_PLANS unset ships no payment checkout.
//
//   npm run e2e:no-checkout                       scans .next/static and the headers of the running site
//   E2E_BASE_URL=http://localhost:3110            the `next start` of that build (default as in e2e/env.ts)
//
// Fails when the client bundle names the payment gateway's checkout or API host, or when the home page's
// Content-Security-Policy allows them. The page-level check (no Buy/Checkout control on /dashboard/plans)
// is journey.billing.plans-flag. Exit 0 with a note when the build has the flag on: nothing to prove.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const STATIC = path.join(ROOT, ".next", "static");
const BASE_URL = (process.env.E2E_BASE_URL || "http://localhost:3110").replace(/\/+$/, "");
const GATEWAY_HOSTS = ["checkout.razorpay.com", "api.razorpay.com"];

if (["true", "1", "on"].includes(String(process.env.NEXT_PUBLIC_PAID_PLANS ?? "").toLowerCase())) {
  console.log("no-checkout: NEXT_PUBLIC_PAID_PLANS is on for this build; nothing to check");
  process.exit(0);
}
if (!fs.existsSync(STATIC)) {
  console.error(`no-checkout: ${path.relative(ROOT, STATIC)} not found; run next build first`);
  process.exit(2);
}

const problems = [];
let scanned = 0;
for (const entry of fs.readdirSync(STATIC, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile() || !/\.(js|css|html|json)$/.test(entry.name)) continue;
  const file = path.join(entry.parentPath, entry.name);
  const text = fs.readFileSync(file, "utf8");
  scanned += 1;
  for (const host of GATEWAY_HOSTS) {
    if (text.includes(host)) problems.push(`${path.relative(ROOT, file)} names ${host}`);
  }
}

try {
  const res = await fetch(`${BASE_URL}/`, { redirect: "manual" });
  const csp = res.headers.get("content-security-policy") ?? "";
  for (const host of GATEWAY_HOSTS) {
    if (csp.includes(host)) problems.push(`Content-Security-Policy on / allows ${host}`);
  }
} catch (error) {
  problems.push(`could not fetch ${BASE_URL}/ (${error.cause?.code ?? error.message}); is next start running?`);
}

// Like every e2e check, this one can wait on an open item (e2e/pending.json, DEC-32/DEC-75): it still runs,
// and reports PENDING instead of failing unless E2E_STRICT=1. FIXED and an unreachable site always fail.
const ID = "ci.no-checkout";
const pending = JSON.parse(fs.readFileSync(path.join(ROOT, "e2e", "pending.json"), "utf8"))[ID];
const strict = ["1", "true"].includes(String(process.env.E2E_STRICT ?? ""));
const unreachable = problems.some((p) => p.startsWith("could not fetch"));

if (problems.length) {
  const summary = `a build without paid plans ships checkout code\n  ${problems.join("\n  ")}`;
  if (pending && !strict && !unreachable) {
    console.log(`no-checkout: PENDING ${ID} waits on ${pending.ticket} — ${summary}`);
    process.exit(0);
  }
  console.error(`no-checkout: FAIL — ${summary}`);
  process.exit(1);
}
if (pending) {
  // DEC-75 a: a fixed check fails until its line is deleted.
  console.error(`no-checkout: FIXED ${ID} (was waiting on ${pending.ticket}): delete its line in e2e/pending.json`);
  process.exit(1);
}
console.log(`no-checkout: PASS — ${scanned} static files and the headers of ${BASE_URL}/ name no payment gateway`);
