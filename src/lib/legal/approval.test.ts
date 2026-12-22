import { describe, expect, it, vi } from "vitest";

import { awaitsApproval, legalApprovalProblem } from "./approval";
import { LEGAL_DOCUMENTS } from "./documents";
import { refuseToStartWithoutLegalConfig } from "./startup";

const NOW = new Date("2027-01-10T06:00:00Z");
const TEXT = { updated: "2027-01-05" };
const approved = (date: string) => ({ NIVAS_LEGAL_APPROVED_ON: date });
const newest = LEGAL_DOCUMENTS.map((doc) => doc.updated)
  .sort()
  .at(-1)!;

function dayBefore(iso: string): string {
  return new Date(Date.parse(iso) - 86_400_000).toISOString().slice(0, 10);
}

describe("counsel's approval of the legal pages (DEC-09, OPS-9)", () => {
  it("covers a text last changed on or before the approval date", () => {
    for (const date of ["2027-01-05", "2027-01-10", " 2027-01-06 "]) {
      expect(awaitsApproval(TEXT, approved(date), NOW), date).toBe(false);
    }
  });

  it("leaves the page a draft without one, or with one that is malformed, future or older than the text", () => {
    expect(awaitsApproval(TEXT, {}, NOW)).toBe(true);
    for (const date of [
      "",
      "yes",
      "2027-1-6",
      "06/01/2027",
      "2027-02-30",
      "2027-13-01",
      "2027-01-06T00:00:00Z",
      "2027-01-11",
      "2027-01-04",
    ]) {
      expect(awaitsApproval(TEXT, approved(date), NOW), date).toBe(true);
    }
  });

  it("brings the notice back when a text changes after the approval", () => {
    expect(awaitsApproval({ updated: "2027-01-06" }, approved("2027-01-05"), NOW)).toBe(true);
    expect(awaitsApproval({ updated: "2027-01-05" }, approved("2027-01-05"), NOW)).toBe(false);
  });

  it("takes today's date in India, where the day starts before it does in UTC", () => {
    const justAfterMidnightInIndia = new Date("2027-01-10T19:00:00Z");
    expect(awaitsApproval(TEXT, approved("2027-01-11"), justAfterMidnightInIndia)).toBe(false);
    expect(awaitsApproval(TEXT, approved("2027-01-12"), justAfterMidnightInIndia)).toBe(true);
  });

  it("reads the environment at call time", () => {
    expect(awaitsApproval(TEXT, undefined, NOW)).toBe(true);
    vi.stubEnv("NIVAS_LEGAL_APPROVED_ON", "2027-01-06");
    try {
      expect(awaitsApproval(TEXT, undefined, NOW)).toBe(false);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("must cover the newest text, and says why it doesn't without its value", () => {
    expect(legalApprovalProblem(approved(newest), new Date(`${newest}T12:00:00Z`))).toBeNull();
    expect(legalApprovalProblem({}, NOW)).toBe("NIVAS_LEGAL_APPROVED_ON is not set");
    expect(legalApprovalProblem(approved("soon"), NOW)).toBe(
      "NIVAS_LEGAL_APPROVED_ON must be a date such as 2026-12-31",
    );
    expect(legalApprovalProblem(approved("2099-01-01"), NOW)).toBe(
      "NIVAS_LEGAL_APPROVED_ON is in the future",
    );
    expect(legalApprovalProblem(approved(dayBefore(newest)), NOW)).toBe(
      "NIVAS_LEGAL_APPROVED_ON is older than the newest legal page text",
    );
  });

  it("stops a production start with one line, and no other", () => {
    const company = {
      NIVAS_LEGAL_NAME: "Nivas Homes Private Limited",
      NIVAS_LEGAL_REGISTERED_OFFICE: "12 MG Road, Bengaluru 560001",
      NIVAS_LEGAL_GRIEVANCE_OFFICER: "A. Officer",
      NIVAS_LEGAL_GRIEVANCE_OFFICER_DESIGNATION: "Grievance Officer",
      NIVAS_LEGAL_GRIEVANCE_OFFICER_PHONE: "+91 80 1234 5678",
      NIVAS_MAIL_DOMAIN: "nivas.in",
    };
    for (const [date, reason] of [
      [undefined, "is not set"],
      ["31-12-2026", "must be a date such as 2026-12-31"],
      ["2999-12-31", "is in the future"],
      [dayBefore(newest), "is older than the newest legal page text"],
    ]) {
      const exit = vi.fn() as unknown as (code: number) => never;
      const log = vi.fn();
      const env = { ...company, NIVAS_LEGAL_APPROVED_ON: date };
      refuseToStartWithoutLegalConfig({ ...env, NIVAS_ENV: "production" }, exit, log);
      expect(exit, reason).toHaveBeenCalledWith(1);
      expect(log.mock.calls, reason).toEqual([
        [
          `[startup] Refusing to start: NIVAS_ENV=production but NIVAS_LEGAL_APPROVED_ON ${reason}. Set them on the server (README, "Legal entity and mailboxes").`,
        ],
      ]);
      vi.mocked(exit).mockClear();
      refuseToStartWithoutLegalConfig({ ...env, NIVAS_ENV: "staging" }, exit, log);
      expect(exit).not.toHaveBeenCalled();
    }
  });
});
