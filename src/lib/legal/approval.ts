/**
 * Counsel's approval of the legal pages (DEC-09, OPS-9): the date they signed
 * the texts off, as server-read runtime config like the company details
 * (`company.ts`). A page shows the DRAFT notice until that date covers its
 * text, so changing a text later brings the notice back until it is approved
 * again. In production (`NIVAS_ENV=production`) the server refuses to start
 * without an approval that covers every page (`startup.ts`).
 *
 * Server only: client bundles don't have this variable.
 */
import { LEGAL_DOCUMENTS, type LegalDocument } from "./documents";

type Env = Readonly<Record<string, string | undefined>>;

export const APPROVAL_VARIABLE = "NIVAS_LEGAL_APPROVED_ON";

/** The date in India, where the company and its counsel are, as YYYY-MM-DD. */
function today(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);
}

function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  // 2026-02-30 parses as 2 March.
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/**
 * Why the approval does not cover a text last changed on `updated`, or null.
 * Names the variable, never its value.
 */
function approvalProblem(updated: string, env: Env, now: Date): string | null {
  const approvedOn = (env[APPROVAL_VARIABLE] ?? "").trim();
  if (!approvedOn) return `${APPROVAL_VARIABLE} is not set`;
  if (!isIsoDate(approvedOn)) return `${APPROVAL_VARIABLE} must be a date such as 2026-12-31`;
  if (approvedOn > today(now)) return `${APPROVAL_VARIABLE} is in the future`;
  if (approvedOn < updated) return `${APPROVAL_VARIABLE} is older than the newest legal page text`;
  return null;
}

/** True while a page must show the DRAFT notice. Read it per request (`await connection()`). */
export function awaitsApproval(
  doc: Pick<LegalDocument, "updated">,
  env: Env = process.env,
  now: Date = new Date(),
): boolean {
  return approvalProblem(doc.updated, env, now) !== null;
}

/** Why the approval does not cover every legal page, or null. */
export function legalApprovalProblem(
  env: Env = process.env,
  now: Date = new Date(),
): string | null {
  const newest =
    LEGAL_DOCUMENTS.map((doc) => doc.updated)
      .sort()
      .at(-1) ?? "";
  return approvalProblem(newest, env, now);
}
