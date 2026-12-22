/**
 * Where the e2e suites point, from the environment (test-strategy §2.4).
 *
 *   E2E_BASE_URL   the website under test          default http://localhost:3110 (qa2's `next start`)
 *   E2E_API_URL    the API the website was built with, origin only
 *                                                  default http://localhost:9110 (the shared mock API)
 *   E2E_SITE_URL   the canonical origin the build used (NEXT_PUBLIC_SITE_URL)
 *                                                  default https://nivas.example (DEC-03)
 *   E2E_NIVAS_ENV  the NIVAS_ENV the website runs with: `production` means indexable
 *                  pages and the production robots.txt; anything else means
 *                  `Disallow: /` and `X-Robots-Tag: noindex` everywhere
 *                                                  default production (how CI builds for the SEO run)
 *   E2E_STRICT=1   pending checks fail like any other (release candidate)
 *   E2E_PAID_PLANS=true when the build has NEXT_PUBLIC_PAID_PLANS on
 *   NIVAS_LEGAL_*, NIVAS_MAIL_DOMAIN  the legal details the website runs with (DEC-112 a, DEC-113 a)
 *                                                  default the e2e test values (e2e/README.md)
 *   E2E_REVALIDATE_KEY the NIVAS_REVALIDATE_KEY the website runs with, when the run may use the
 *                  DEC-111 warm-up (global setup) and check its 200; unset, only the 404s are checked
 *   E2E_GONE_REF, E2E_RENAMED_PATH, …  fixture refs when the API is not the mock (see e2e/README.md)
 */

function trimSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

export const BASE_URL = trimSlash(process.env.E2E_BASE_URL || "http://localhost:3110");
export const API_URL = trimSlash(process.env.E2E_API_URL || "http://localhost:9110");
export const SITE_URL = trimSlash(process.env.E2E_SITE_URL || "https://nivas.example");
export const NIVAS_ENV = process.env.E2E_NIVAS_ENV || "production";
export const IS_PRODUCTION_ENV = NIVAS_ENV === "production";
export const STRICT = process.env.E2E_STRICT === "1" || process.env.E2E_STRICT === "true";
export const PAID_PLANS = process.env.E2E_PAID_PLANS === "true";
/** The website's DEC-111 warm-up key (a test value in CI, never a deploy's), or "" when the run doesn't know it. */
export const REVALIDATE_KEY = (process.env.E2E_REVALIDATE_KEY ?? "").trim();

/**
 * The company details the website runs with (DEC-112 a): production refuses to start without them. The
 * defaults are the e2e test values (fe2-to-qa2 DEC-112 #1), not a real company or officer; CI sets the same
 * `NIVAS_LEGAL_*` / `NIVAS_MAIL_DOMAIN` for the website and the run.
 */
export const LEGAL = {
  name: process.env.NIVAS_LEGAL_NAME || "Nivas Test Homes Private Limited",
  registeredOffice: process.env.NIVAS_LEGAL_REGISTERED_OFFICE || "1 Test Road, Bengaluru 560001",
  grievanceOfficer: process.env.NIVAS_LEGAL_GRIEVANCE_OFFICER || "Test Officer",
  grievanceDesignation: process.env.NIVAS_LEGAL_GRIEVANCE_OFFICER_DESIGNATION || "Grievance Officer",
  grievancePhone: process.env.NIVAS_LEGAL_GRIEVANCE_OFFICER_PHONE || "+91 80 0000 0000",
  // nivas.in, not nivas.example: production refuses reserved domains (RC-WEB-PRIVACY-SEO-1).
  mailDomain: (process.env.NIVAS_MAIL_DOMAIN || "nivas.in").toLowerCase(),
  // Counsel's approval (DEC-09). Today, so it covers whatever the texts' newest date is.
  approvedOn: process.env.NIVAS_LEGAL_APPROVED_ON || new Date().toISOString().slice(0, 10),
} as const;

/** The API under `/api/v1`. */
export const API_V1 = `${API_URL}/api/v1`;

/** Password of the demo and mock accounts (published in the team brief; not a secret). */
export const DEMO_PASSWORD = process.env.E2E_DEMO_PASSWORD || "demo-password-1234";

/** Hosts the browser must never reach in a test run (analytics, tag manager). */
export const BLOCKED_HOSTS = [
  "www.googletagmanager.com",
  "www.google-analytics.com",
  "region1.google-analytics.com",
  "analytics.google.com",
  "stats.g.doubleclick.net",
];
