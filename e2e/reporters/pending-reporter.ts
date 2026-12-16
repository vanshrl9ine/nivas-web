import fs from "node:fs";
import path from "node:path";

import type { FullConfig, Reporter, TestCase, TestResult } from "@playwright/test/reporter";

/**
 * Prints, after the run, which checks are still pending (and on which
 * tickets), which pending checks pass now (FIXED: delete their line from
 * e2e/pending.json), and writes the same as JSON next to the other results
 * (`<outputDir>/pending-summary.json`) for CI to upload.
 */

interface Row {
  id: string;
  title: string;
  project: string;
  ticket: string;
  failure?: string;
}

function annotation(result: TestResult, test: TestCase, type: string): string | undefined {
  return (
    result.annotations?.find((a) => a.type === type)?.description ??
    test.annotations.find((a) => a.type === type)?.description
  );
}

export default class PendingReporter implements Reporter {
  private readonly pending = new Map<string, Row>();
  private readonly fixed = new Map<string, Row>();
  private outputFile = "";

  onBegin(config: FullConfig): void {
    const outputDir = config.projects[0]?.outputDir ?? path.join(process.cwd(), "test-results");
    this.outputFile = path.join(outputDir, "..", "pending-summary.json");
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    const id = annotation(result, test, "check");
    const pending = annotation(result, test, "pending");
    if (!id || !pending) return;
    const project = test.parent.project()?.name ?? "";
    const key = `${project}:${id}`;
    const row: Row = { id, title: test.title, project, ticket: pending.split(":")[0] };
    const fixed = annotation(result, test, "fixed");
    if (fixed && result.status === "passed") {
      this.fixed.set(key, row);
      this.pending.delete(key);
    } else {
      row.failure = annotation(result, test, "pending-failure") ?? result.error?.message?.split("\n")[0];
      this.pending.set(key, row);
    }
  }

  onEnd(): void {
    const pending = [...this.pending.values()];
    const fixed = [...this.fixed.values()];
    if (!pending.length && !fixed.length) return;

    const byTicket = new Map<string, number>();
    for (const row of pending) byTicket.set(row.ticket, (byTicket.get(row.ticket) ?? 0) + 1);
    const lines: string[] = [""];
    lines.push(
      `Pending checks: ${pending.length}` +
        (byTicket.size
          ? ` (${[...byTicket.entries()]
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([ticket, n]) => `${ticket} ${n}`)
              .join(", ")})`
          : ""),
    );
    for (const row of pending.sort((a, b) => a.id.localeCompare(b.id))) {
      const first = (row.failure ?? "").split("\n")[0].slice(0, 160);
      lines.push(`  PENDING ${row.id} [${row.project}] waits on ${row.ticket}${first ? ` — ${first}` : ""}`);
    }
    if (fixed.length) {
      lines.push(`Fixed (pass now; delete their lines from e2e/pending.json): ${fixed.length}`);
      for (const row of fixed.sort((a, b) => a.id.localeCompare(b.id))) {
        lines.push(`  FIXED ${row.id} [${row.project}] (was waiting on ${row.ticket})`);
      }
    }
    console.log(lines.join("\n"));

    try {
      fs.mkdirSync(path.dirname(this.outputFile), { recursive: true });
      fs.writeFileSync(this.outputFile, `${JSON.stringify({ pending, fixed }, null, 2)}\n`);
    } catch {
      // The summary on stdout is what matters; the file is a convenience for CI.
    }
  }
}
