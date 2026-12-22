/**
 * Who runs Nivas, as the legal pages state it (PM-SEEKER-02/03, DEC-112 a).
 *
 * The registered company, its office, the Grievance Officer (name,
 * designation, phone) and the mail domain are server-read runtime config, not code: the launch team fills them
 * in on the server (OPS-9) without a rebuild. Outside production an unset
 * value shows its bracketed placeholder. The DRAFT notice (DEC-09) is
 * counsel's approval, a separate variable (`approval.ts`). In production (`NIVAS_ENV=production`) the server
 * refuses to start while any value is missing or still a placeholder
 * (`src/instrumentation.ts`), and a page that reads them fails rather than
 * publish a placeholder.
 *
 * Server only: client bundles don't have these variables.
 */

type Env = Readonly<Record<string, string | undefined>>;

export const COMPANY = {
  brand: "Nivas",
  /** Grievances acknowledged within this many hours (IT Rules 2021, rule 3(2)). */
  acknowledgeHours: 24,
  /** Grievances resolved within this many days. */
  resolveDays: 15,
} as const;

/** The variables, in the order the docs and the OPS item list them (DEC-112 a). */
export const LEGAL_VARIABLES = {
  legalName: "NIVAS_LEGAL_NAME",
  registeredOffice: "NIVAS_LEGAL_REGISTERED_OFFICE",
  grievanceOfficer: "NIVAS_LEGAL_GRIEVANCE_OFFICER",
  grievanceDesignation: "NIVAS_LEGAL_GRIEVANCE_OFFICER_DESIGNATION",
  grievancePhone: "NIVAS_LEGAL_GRIEVANCE_OFFICER_PHONE",
  mailDomain: "NIVAS_MAIL_DOMAIN",
} as const;

export type LegalField = keyof typeof LEGAL_VARIABLES;

/** What a page shows while a value is unset outside production. */
export const LEGAL_PLACEHOLDERS: Record<LegalField, string> = {
  legalName: "[Registered company name]",
  registeredOffice: "[Registered office address, city, PIN code]",
  grievanceOfficer: "[Name of the Grievance Officer]",
  grievanceDesignation: "[Designation of the Grievance Officer]",
  grievancePhone: "[Grievance Officer's phone number]",
  // A reserved domain, so a draft never links a mailbox someone else could own.
  mailDomain: "nivas.example",
};

export type LegalConfig = Record<LegalField, string>;

export type MailboxName = "support" | "grievance" | "privacy";

export const MAILBOXES: readonly MailboxName[] = ["support", "grievance", "privacy"];

/** Thrown when production runs without a usable legal value. Names only, never values. */
export class LegalConfigError extends Error {
  constructor(readonly problems: readonly string[]) {
    super(`NIVAS_ENV=production but ${problems.join("; ")}`);
    this.name = "LegalConfigError";
  }
}

function isProduction(env: Env): boolean {
  return (env.NIVAS_ENV ?? "").trim().toLowerCase() === "production";
}

/** True for a value that still holds a bracketed placeholder such as "[Name]". */
export function isPlaceholder(value: string): boolean {
  return /\[[^\]]*\]/.test(value);
}

// A bare lower-case domain: labels of letters, digits and hyphens, at least one dot.
const DOMAIN_PATTERN = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/**
 * Why a mail domain is unusable, or null. The mailboxes are `support@`,
 * `grievance@` and `privacy@` the domain, so it has no scheme, port, path,
 * `@` or `www.` (a site host is not a mail domain).
 */
export function mailDomainProblem(domain: string): string | null {
  if (!DOMAIN_PATTERN.test(domain)) {
    return "must be a bare domain such as example.in (no scheme, port, path or @)";
  }
  if (domain.startsWith("www.")) return "must not start with www.";
  return null;
}

// Names reserved for documentation and testing (RFC 2606, RFC 6761): no mail
// to them is ever delivered.
const RESERVED_TLDS = ["example", "test", "invalid", "localhost", "local"];
const RESERVED_DOMAINS = ["example.com", "example.net", "example.org"];

/**
 * True for a reserved mail domain such as the draft fallback `nivas.example`.
 * Production refuses one even when it is set on purpose
 * (RC-WEB-PRIVACY-SEO-1): published mailboxes must receive mail.
 */
export function isReservedDomain(domain: string): boolean {
  const tld = domain.slice(domain.lastIndexOf(".") + 1);
  return (
    RESERVED_TLDS.includes(tld) ||
    RESERVED_DOMAINS.some((reserved) => domain === reserved || domain.endsWith(`.${reserved}`))
  );
}

/**
 * Why the Grievance Officer's phone is unusable, or null: digits with an
 * optional leading +, spaces or hyphens, 8 to 15 digits in all.
 */
export function phoneProblem(phone: string): string | null {
  const digits = phone.replace(/\D/g, "").length;
  if (!/^\+?\d[\d -]*\d$/.test(phone) || digits < 8 || digits > 15) {
    return "must be a phone number such as +91 80 1234 5678 (8 to 15 digits)";
  }
  return null;
}

/** The format check for a field, if it has one. */
function formatProblem(field: LegalField, value: string): string | null {
  if (field === "mailDomain") return mailDomainProblem(value);
  if (field === "grievancePhone") return phoneProblem(value);
  return null;
}

function read(env: Env, field: LegalField): string {
  const raw = (env[LEGAL_VARIABLES[field]] ?? "").trim().replace(/\s+/g, " ");
  return field === "mailDomain" ? raw.toLowerCase() : raw;
}

/** Every problem with the legal config, naming variables but never their values. */
export function legalConfigProblems(env: Env = process.env): string[] {
  const problems: string[] = [];
  for (const field of Object.keys(LEGAL_VARIABLES) as LegalField[]) {
    const name = LEGAL_VARIABLES[field];
    const value = read(env, field);
    if (!value) problems.push(`${name} is not set`);
    else if (isPlaceholder(value)) problems.push(`${name} is still a bracketed placeholder`);
    else {
      const problem = formatProblem(field, value);
      if (problem) problems.push(`${name} ${problem}`);
      else if (field === "mailDomain" && isReservedDomain(value)) {
        problems.push(`${name} is a reserved domain that receives no mail`);
      }
    }
  }
  return problems;
}

/** Throws in production while any legal value is missing, a placeholder or malformed. */
export function assertLegalConfig(env: Env = process.env): void {
  if (!isProduction(env)) return;
  const problems = legalConfigProblems(env);
  if (problems.length) throw new LegalConfigError(problems);
}

/**
 * The legal values for this request. Outside production an unset or unusable
 * value falls back to its placeholder; in production it throws instead.
 */
export function legalConfig(env: Env = process.env): LegalConfig {
  assertLegalConfig(env);
  const config = { ...LEGAL_PLACEHOLDERS };
  for (const field of Object.keys(LEGAL_VARIABLES) as LegalField[]) {
    const value = read(env, field);
    if (!value) continue;
    if (formatProblem(field, value)) continue;
    config[field] = value;
  }
  return config;
}

/** `support@{domain}`, `grievance@{domain}`, `privacy@{domain}`. */
export function mailbox(name: MailboxName, config: Pick<LegalConfig, "mailDomain">): string {
  return `${name}@${config.mailDomain}`;
}
