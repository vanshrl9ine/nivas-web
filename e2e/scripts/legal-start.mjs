#!/usr/bin/env node
// DEC-112 a, DEC-113 a: a production `next start` refuses to run without the company's legal details.
//
//   npm run e2e:legal-start        needs a finished `next build` in .next (the gate's build)
//
// Starts this build's `next start` on free local ports with NIVAS_ENV=production, once without each of the
// seven variables, once with one still a bracketed placeholder, once with a malformed and once with a reserved
// mail domain (nivas.example, RC-WEB-PRIVACY-SEO-1), once each with an approval date (DEC-09) that is
// malformed, in the future and older than the texts, and this production build once without NIVAS_ENV and
// once with NIVAS_ENV=staging (RC-WEB-PRIVACY-SEO-2): each must exit 1 with a log line that names the
// variable and none of the values. Then once with all seven (mail domain nivas.in, approved today),
// which must come up and answer /grievance with 200. The values are the e2e test ones (e2e/env.ts LEGAL),
// not a real company. Ports come from the OS (port 0), so no team port is touched.
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const NEXT_BIN = path.join(ROOT, "node_modules", "next", "dist", "bin", "next");
const EXIT_WITHIN_MS = 60_000;
const READY_WITHIN_MS = 60_000;

const LEGAL = {
  NIVAS_LEGAL_NAME: process.env.NIVAS_LEGAL_NAME || "Nivas Test Homes Private Limited",
  NIVAS_LEGAL_REGISTERED_OFFICE: process.env.NIVAS_LEGAL_REGISTERED_OFFICE || "1 Test Road, Bengaluru 560001",
  NIVAS_LEGAL_GRIEVANCE_OFFICER: process.env.NIVAS_LEGAL_GRIEVANCE_OFFICER || "Test Officer",
  NIVAS_LEGAL_GRIEVANCE_OFFICER_DESIGNATION: process.env.NIVAS_LEGAL_GRIEVANCE_OFFICER_DESIGNATION || "Grievance Officer",
  NIVAS_LEGAL_GRIEVANCE_OFFICER_PHONE: process.env.NIVAS_LEGAL_GRIEVANCE_OFFICER_PHONE || "+91 80 0000 0000",
  // Production refuses reserved domains such as nivas.example (RC-WEB-PRIVACY-SEO-1), so the DEC-03 brand domain.
  NIVAS_MAIL_DOMAIN: process.env.NIVAS_MAIL_DOMAIN || "nivas.in",
  NIVAS_LEGAL_APPROVED_ON: process.env.NIVAS_LEGAL_APPROVED_ON || new Date().toISOString().slice(0, 10),
};

if (!fs.existsSync(path.join(ROOT, ".next", "BUILD_ID"))) {
  console.error("legal-start: .next/BUILD_ID not found; run next build first");
  process.exit(2);
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

/** Runs `next start` with `legal` and reports how it ended: {exit, log} or {ready, status}. */
async function start(legal, { expectReady, nivasEnv = "production" }) {
  const port = await freePort();
  const env = { ...process.env, NIVAS_ENV: nivasEnv, NEXT_TELEMETRY_DISABLED: "1" };
  if (nivasEnv === null) delete env.NIVAS_ENV;
  for (const name of Object.keys(LEGAL)) delete env[name];
  Object.assign(env, legal);
  const child = spawn(process.execPath, [NEXT_BIN, "start", "-p", String(port), "-H", "127.0.0.1"], {
    cwd: ROOT,
    env,
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });
  let log = "";
  child.stdout.on("data", (d) => (log += d));
  child.stderr.on("data", (d) => (log += d));
  const exited = new Promise((resolve) => child.on("exit", (code, signal) => resolve({ code, signal })));
  const stop = () => {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      /* already gone */
    }
  };

  if (!expectReady) {
    const timer = new Promise((resolve) => setTimeout(() => resolve(null), EXIT_WITHIN_MS));
    const ended = await Promise.race([exited, timer]);
    if (!ended) stop();
    return { ended, log };
  }

  const deadline = Date.now() + READY_WITHIN_MS;
  let status = 0;
  while (Date.now() < deadline) {
    const ended = await Promise.race([exited, new Promise((resolve) => setTimeout(() => resolve(null), 1000))]);
    if (ended) return { ended, log };
    status = await fetch(`http://127.0.0.1:${port}/grievance`).then((r) => r.status).catch(() => 0);
    if (status) break;
  }
  stop();
  await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 5000))]);
  return { ended: null, status, log };
}

const problems = [];
const values = Object.values(LEGAL);
// The mail domain is the brand's public domain, not a secret: only the other values count as a leak.
const leaks = (log) => values.filter((v) => v !== LEGAL.NIVAS_MAIL_DOMAIN && log.includes(v));

const cases = [
  ...Object.keys(LEGAL).map((name) => {
    const legal = { ...LEGAL };
    delete legal[name];
    return { label: `without ${name}`, name, legal };
  }),
  { label: "with NIVAS_LEGAL_NAME still a placeholder", name: "NIVAS_LEGAL_NAME", legal: { ...LEGAL, NIVAS_LEGAL_NAME: "[Registered company name]" } },
  { label: "with NIVAS_MAIL_DOMAIN as a URL", name: "NIVAS_MAIL_DOMAIN", legal: { ...LEGAL, NIVAS_MAIL_DOMAIN: "https://www.nivas.in" } },
  // RC-WEB-PRIVACY-SEO-1: a reserved domain receives no mail, so production refuses it.
  { label: "with NIVAS_MAIL_DOMAIN=nivas.example (reserved)", name: "NIVAS_MAIL_DOMAIN", legal: { ...LEGAL, NIVAS_MAIL_DOMAIN: "nivas.example" } },
  // DEC-09: counsel's approval must be a real date, not in the future, and cover the newest text.
  { label: "with NIVAS_LEGAL_APPROVED_ON malformed", name: "NIVAS_LEGAL_APPROVED_ON", legal: { ...LEGAL, NIVAS_LEGAL_APPROVED_ON: "31/12/2026" } },
  { label: "with NIVAS_LEGAL_APPROVED_ON in the future", name: "NIVAS_LEGAL_APPROVED_ON", legal: { ...LEGAL, NIVAS_LEGAL_APPROVED_ON: "2999-12-31" } },
  { label: "with NIVAS_LEGAL_APPROVED_ON older than the texts", name: "NIVAS_LEGAL_APPROVED_ON", legal: { ...LEGAL, NIVAS_LEGAL_APPROVED_ON: "2020-01-01" } },
  // RC-WEB-PRIVACY-SEO-2: this build was made with NIVAS_ENV=production, so a start without it is refused too.
  { label: "a production build started without NIVAS_ENV", name: "NIVAS_ENV", legal: { ...LEGAL }, nivasEnv: null },
  { label: "a production build started with NIVAS_ENV=staging", name: "NIVAS_ENV", legal: { ...LEGAL }, nivasEnv: "staging" },
];

for (const c of cases) {
  const { ended, log } = await start(c.legal, { expectReady: false, ...("nivasEnv" in c ? { nivasEnv: c.nivasEnv } : {}) });
  const line = log.split("\n").find((l) => /refusing to start/i.test(l)) ?? "";
  if (!ended) problems.push(`${c.label}: still running after ${EXIT_WITHIN_MS / 1000} s (want exit 1)`);
  else if (ended.code !== 1) problems.push(`${c.label}: exit ${ended.code ?? ended.signal} (want 1)`);
  if (!line) problems.push(`${c.label}: no "Refusing to start" log line`);
  else if (!line.includes(c.name)) problems.push(`${c.label}: the log line does not name ${c.name}: ${line.trim()}`);
  const leaked = leaks(log);
  if (leaked.length) problems.push(`${c.label}: the log prints values: ${leaked.join(", ")}`);
  console.log(`legal-start: ${c.label}: ${ended ? `exit ${ended.code ?? ended.signal}` : "still running"}`);
}

const ok = await start(LEGAL, { expectReady: true });
if (ok.ended) problems.push(`with all seven: exited ${ok.ended.code ?? ok.ended.signal} (want it to serve): ${ok.log.trim().split("\n").slice(-3).join(" | ")}`);
else if (ok.status !== 200) problems.push(`with all seven: /grievance answered ${ok.status || "nothing"} (want 200)`);
console.log(`legal-start: with all seven: ${ok.ended ? "exited" : `served /grievance ${ok.status}`}`);

if (problems.length) {
  console.error(`legal-start: FAIL\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log(`legal-start: PASS — ${cases.length} refused configs exit 1 naming the variable, none prints a value; the full config serves /grievance`);
