import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { LegalPage } from "@/components/legal/legal-page";

import {
  assertLegalConfig,
  LEGAL_PLACEHOLDERS,
  LEGAL_VARIABLES,
  legalConfig,
  LegalConfigError,
  legalConfigProblems,
  mailbox,
  MAILBOXES,
} from "./company";
import {
  CONTACT,
  fillLegalDocument,
  GRIEVANCE,
  LEGAL_DOCUMENTS,
  needsLegalConfig,
  PRIVACY,
  REFUNDS,
  TERMS,
} from "./documents";
import {
  buildEnvProblem,
  refuseToStartOnBuildEnvMismatch,
  refuseToStartWithoutLegalConfig,
} from "./startup";

const FILLED = {
  NIVAS_LEGAL_NAME: "Nivas Homes Private Limited",
  NIVAS_LEGAL_REGISTERED_OFFICE: "12 MG Road, Bengaluru 560001",
  NIVAS_LEGAL_GRIEVANCE_OFFICER: "A. Officer",
  NIVAS_LEGAL_GRIEVANCE_OFFICER_DESIGNATION: "Grievance Officer and Head of Trust",
  NIVAS_LEGAL_GRIEVANCE_OFFICER_PHONE: "+91 80 1234 5678",
  NIVAS_MAIL_DOMAIN: "nivas.in",
};
const PRODUCTION = { NIVAS_ENV: "production", ...FILLED };
/** Counsel's approval, today: it covers every text. */
const APPROVED = { NIVAS_LEGAL_APPROVED_ON: new Date().toISOString().slice(0, 10) };

describe("legal config (PM-SEEKER-02/03, DEC-112 a)", () => {
  it("names exactly the six company variables OPS-9 lists", () => {
    expect(Object.values(LEGAL_VARIABLES)).toEqual([
      "NIVAS_LEGAL_NAME",
      "NIVAS_LEGAL_REGISTERED_OFFICE",
      "NIVAS_LEGAL_GRIEVANCE_OFFICER",
      "NIVAS_LEGAL_GRIEVANCE_OFFICER_DESIGNATION",
      "NIVAS_LEGAL_GRIEVANCE_OFFICER_PHONE",
      "NIVAS_MAIL_DOMAIN",
    ]);
  });

  it("reads the values from the environment at call time", () => {
    expect(legalConfig(FILLED)).toEqual({
      legalName: "Nivas Homes Private Limited",
      registeredOffice: "12 MG Road, Bengaluru 560001",
      grievanceOfficer: "A. Officer",
      grievanceDesignation: "Grievance Officer and Head of Trust",
      grievancePhone: "+91 80 1234 5678",
      mailDomain: "nivas.in",
    });
    vi.stubEnv("NIVAS_MAIL_DOMAIN", "Example.IN");
    try {
      expect(legalConfig().mailDomain).toBe("example.in");
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("keeps the placeholders outside production", () => {
    for (const env of [{}, { NIVAS_ENV: "local" }, { NIVAS_ENV: "staging" }]) {
      expect(legalConfig(env)).toEqual(LEGAL_PLACEHOLDERS);
      expect(() => assertLegalConfig(env)).not.toThrow();
    }
  });

  it("builds support@, grievance@ and privacy@ at the mail domain, never the site host", () => {
    expect(MAILBOXES.map((name) => mailbox(name, legalConfig(FILLED)))).toEqual([
      "support@nivas.in",
      "grievance@nivas.in",
      "privacy@nivas.in",
    ]);
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");
    try {
      expect(mailbox("grievance", legalConfig({}))).toBe("grievance@nivas.example");
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("rejects a mail domain with a port, a scheme, a path, an @ or www.", () => {
    for (const bad of [
      "localhost:3000",
      "https://nivas.in",
      "nivas.in/",
      "a@nivas.in",
      "www.nivas.in",
      "localhost",
    ]) {
      const problems = legalConfigProblems({ ...FILLED, NIVAS_MAIL_DOMAIN: bad });
      expect(problems, bad).toHaveLength(1);
      expect(problems[0]).toMatch(/^NIVAS_MAIL_DOMAIN /);
      // Outside production a bad domain falls back to the placeholder.
      expect(legalConfig({ NIVAS_MAIL_DOMAIN: bad }).mailDomain).toBe("nivas.example");
    }
  });

  it("refuses production with a missing or bracketed value, naming variables but not values", () => {
    expect(() => assertLegalConfig(PRODUCTION)).not.toThrow();
    expect(() => legalConfig({ NIVAS_ENV: "production" })).toThrow(LegalConfigError);
    try {
      assertLegalConfig({
        ...PRODUCTION,
        NIVAS_LEGAL_NAME: " ",
        NIVAS_LEGAL_GRIEVANCE_OFFICER: "[Name of the Grievance Officer]",
      });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(LegalConfigError);
      expect((error as LegalConfigError).problems).toEqual([
        "NIVAS_LEGAL_NAME is not set",
        "NIVAS_LEGAL_GRIEVANCE_OFFICER is still a bracketed placeholder",
      ]);
      expect((error as Error).message).not.toContain("Grievance Officer]");
    }
    for (const [name, value] of Object.entries(LEGAL_PLACEHOLDERS)) {
      if (!value.startsWith("[")) continue;
      expect(
        legalConfigProblems({
          ...FILLED,
          [LEGAL_VARIABLES[name as keyof typeof LEGAL_VARIABLES]]: value,
        }),
      ).toHaveLength(1);
    }
  });
});

describe("grievance officer phone", () => {
  it("takes a phone number and refuses anything else in production", () => {
    for (const good of ["+91 80 1234 5678", "080-12345678", "1800 123 4567"]) {
      expect(
        legalConfigProblems({ ...FILLED, NIVAS_LEGAL_GRIEVANCE_OFFICER_PHONE: good }),
        good,
      ).toEqual([]);
    }
    for (const bad of ["call us", "12345", "+91 80 1234 5678 ext 2", "tel:+918012345678"]) {
      expect(
        legalConfigProblems({ ...FILLED, NIVAS_LEGAL_GRIEVANCE_OFFICER_PHONE: bad }),
        bad,
      ).toEqual([
        "NIVAS_LEGAL_GRIEVANCE_OFFICER_PHONE must be a phone number such as +91 80 1234 5678 (8 to 15 digits)",
      ]);
    }
  });
});

describe("reserved mail domains (RC-WEB-PRIVACY-SEO-1)", () => {
  it("refuses a reserved domain in production even when it is set on purpose", () => {
    for (const reserved of [
      "nivas.example",
      "mail.test",
      "nivas.invalid",
      "app.localhost",
      "nivas.local",
      "example.com",
      "mail.example.org",
    ]) {
      expect(legalConfigProblems({ ...FILLED, NIVAS_MAIL_DOMAIN: reserved }), reserved).toEqual([
        "NIVAS_MAIL_DOMAIN is a reserved domain that receives no mail",
      ]);
      expect(() => assertLegalConfig({ ...PRODUCTION, NIVAS_MAIL_DOMAIN: reserved })).toThrow(
        LegalConfigError,
      );
    }
    try {
      assertLegalConfig({ ...PRODUCTION, NIVAS_MAIL_DOMAIN: "nivas.example" });
    } catch (error) {
      expect((error as Error).message).toContain("NIVAS_MAIL_DOMAIN");
      expect((error as Error).message).not.toContain("nivas.example");
    }
  });

  it("takes ordinary domains, and keeps nivas.example outside production", () => {
    for (const domain of ["nivas.in", "mail.nivas.co.in", "examples.com", "testing.in"]) {
      expect(legalConfigProblems({ ...FILLED, NIVAS_MAIL_DOMAIN: domain }), domain).toEqual([]);
    }
    expect(legalConfig({ NIVAS_MAIL_DOMAIN: "nivas.example" }).mailDomain).toBe("nivas.example");
    expect(
      legalConfig({ NIVAS_ENV: "staging", NIVAS_MAIL_DOMAIN: "nivas.example" }).mailDomain,
    ).toBe("nivas.example");
  });
});

describe("build and run-time NIVAS_ENV (RC-WEB-PRIVACY-SEO-2)", () => {
  it("refuses a production build started without NIVAS_ENV=production, naming no value", () => {
    for (const runtime of [undefined, "", "staging", "local", "prod"]) {
      const problem = buildEnvProblem("production", { NIVAS_ENV: runtime });
      expect(problem, String(runtime)).toMatch(/production build .* not production at next start/);
      // "prod" is inside "production", so only the other values can be checked for.
      if (runtime && runtime !== "prod") expect(problem).not.toContain(runtime);
    }
    const exit = vi.fn() as unknown as (code: number) => never;
    const log = vi.fn();
    refuseToStartOnBuildEnvMismatch("production", { NIVAS_ENV: "staging" }, exit, log);
    expect(exit).toHaveBeenCalledWith(1);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0][0]).toMatch(
      /^\[startup\] Refusing to start: this is a production build/,
    );
  });

  it("starts when both agree, and for any non-production build", () => {
    expect(buildEnvProblem("production", { NIVAS_ENV: " Production " })).toBeNull();
    expect(buildEnvProblem("", { NIVAS_ENV: "production" })).toBeNull();
    expect(buildEnvProblem(undefined, {})).toBeNull();
    expect(buildEnvProblem("staging", { NIVAS_ENV: "local" })).toBeNull();
    const exit = vi.fn() as unknown as (code: number) => never;
    refuseToStartOnBuildEnvMismatch("production", { NIVAS_ENV: "production" }, exit, vi.fn());
    refuseToStartOnBuildEnvMismatch("", {}, exit, vi.fn());
    expect(exit).not.toHaveBeenCalled();
  });

  it("is inlined at build and checked before the legal config", () => {
    const root = join(__dirname, "../../..");
    const config = readFileSync(join(root, "next.config.ts"), "utf8");
    expect(config).toContain('NIVAS_BUILD_ENV: process.env.NIVAS_ENV ?? ""');
    const source = readFileSync(join(__dirname, "../../instrumentation.ts"), "utf8");
    expect(source.indexOf("refuseToStartOnBuildEnvMismatch();")).toBeGreaterThan(0);
    expect(source.indexOf("refuseToStartOnBuildEnvMismatch();")).toBeLessThan(
      source.indexOf("refuseToStartWithoutLegalConfig();"),
    );
  });
});

describe("start-up check (src/instrumentation.ts)", () => {
  it("exits with code 1 and one log line in production without the values", () => {
    const exit = vi.fn() as unknown as (code: number) => never;
    const log = vi.fn();
    refuseToStartWithoutLegalConfig(
      { NIVAS_ENV: "production", NIVAS_LEGAL_NAME: "Nivas Homes" },
      exit,
      log,
    );
    expect(exit).toHaveBeenCalledWith(1);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0][0]).toMatch(
      /^\[startup\] Refusing to start: NIVAS_ENV=production but NIVAS_LEGAL_REGISTERED_OFFICE is not set; NIVAS_LEGAL_GRIEVANCE_OFFICER is not set; NIVAS_LEGAL_GRIEVANCE_OFFICER_DESIGNATION is not set; NIVAS_LEGAL_GRIEVANCE_OFFICER_PHONE is not set; NIVAS_MAIL_DOMAIN is not set; NIVAS_LEGAL_APPROVED_ON is not set/,
    );
    expect(log.mock.calls[0][0]).not.toContain("Nivas Homes");
  });

  it("starts in production with every value, and always outside production", () => {
    const exit = vi.fn() as unknown as (code: number) => never;
    refuseToStartWithoutLegalConfig({ ...PRODUCTION, ...APPROVED }, exit, vi.fn());
    refuseToStartWithoutLegalConfig({}, exit, vi.fn());
    refuseToStartWithoutLegalConfig({ NIVAS_ENV: "staging" }, exit, vi.fn());
    expect(exit).not.toHaveBeenCalled();
  });

  it("is wired into instrumentation for the Node.js server, not the build", () => {
    const source = readFileSync(join(__dirname, "../../instrumentation.ts"), "utf8");
    expect(source).toContain("refuseToStartWithoutLegalConfig()");
    expect(source).toContain('process.env.NEXT_PHASE === "phase-production-build"');
  });
});

describe("legal pages fill the config per request", () => {
  it("knows which pages name the company or a mailbox", () => {
    const needing = LEGAL_DOCUMENTS.filter(needsLegalConfig)
      .map((doc) => doc.path)
      .sort();
    expect(needing).toEqual(
      [CONTACT, GRIEVANCE, PRIVACY, REFUNDS, TERMS].map((doc) => doc.path).sort(),
    );
  });

  it("reads the approval, and the config where it is needed, on each request", () => {
    for (const doc of LEGAL_DOCUMENTS) {
      const source = readFileSync(join(__dirname, `../../app/(legal)${doc.path}/page.tsx`), "utf8");
      // Counsel's approval, like the company details, is read per request: never prerendered.
      expect(source, doc.path).toMatch(/await connection\(\)/);
      expect(source, doc.path).toMatch(/doc=\{([A-Z_]+)\} draft=\{awaitsApproval\(\1\)\}/);
      expect(/legal=\{legalConfig\(\)\}/.test(source), doc.path).toBe(needsLegalConfig(doc));
    }
    const account = readFileSync(join(__dirname, "../../app/account/page.tsx"), "utf8");
    expect(account).toMatch(/await connection\(\)/);
    expect(account).toContain('mailbox("privacy", legalConfig())');
  });

  it("refuses to render a page that needs the config without it", () => {
    expect(() => fillLegalDocument(GRIEVANCE)).toThrow(/needs the legal config/);
  });

  it("shows the real values and mailboxes, with no token, placeholder or site host left", () => {
    const config = legalConfig(PRODUCTION);
    for (const doc of [CONTACT, GRIEVANCE, PRIVACY, REFUNDS, TERMS]) {
      const markup = renderToStaticMarkup(
        createElement(LegalPage, { doc, draft: false, legal: config }),
      );
      expect(markup, doc.path).not.toMatch(/\{(legalName|registeredOffice|grievanceOfficer)\}/);
      // A bracketed placeholder such as "[Registered company name]" (not the JSON-LD arrays).
      expect(markup, doc.path).not.toMatch(/\[[A-Za-z][^\]{}"]*\]/);
      expect(markup, doc.path).not.toMatch(/@(localhost|www\.)/);
      for (const match of markup.matchAll(/mailto:([^"]+)"/g)) {
        expect(match[1]).toMatch(/^(support|grievance|privacy)@nivas\.in$/);
      }
    }
    const grievance = renderToStaticMarkup(
      createElement(LegalPage, { doc: GRIEVANCE, draft: false, legal: config }),
    );
    expect(grievance).toContain("A. Officer, Grievance Officer and Head of Trust");
    expect(grievance).toContain("Phone: +91 80 1234 5678");
    expect(grievance).not.toContain("tel:");
    expect(grievance).toContain("Nivas Homes Private Limited");
    expect(grievance).toContain("12 MG Road, Bengaluru 560001");
    expect(grievance).toContain('href="mailto:grievance@nivas.in"');
    const terms = renderToStaticMarkup(
      createElement(LegalPage, { doc: TERMS, draft: false, legal: config }),
    );
    expect(terms).toContain("operated by Nivas Homes Private Limited.");
    // DEC-112 a: /terms links support@ at the mail domain, like /contact and /refunds.
    expect(terms).toContain('href="mailto:support@nivas.in"');
  });
});
