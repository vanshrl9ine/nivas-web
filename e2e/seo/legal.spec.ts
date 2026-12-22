import { LEGAL } from "../env";
import { check, expect, test } from "../fixtures/test";
import { collect } from "./lib/rules";

/**
 * DEC-112 a / DEC-113 a: the company's legal details and mailboxes are runtime config. The pages that name
 * them show the values the website runs with (LEGAL in e2e/env.ts), never a bracketed placeholder or an
 * unfilled `{token}`, and every mailbox they link is support@, grievance@ or privacy@ the mail domain.
 */

const LEGAL_PAGES = ["/grievance", "/contact", "/terms", "/privacy", "/refunds"];

/** Mailboxes each page must link (src/lib/legal/documents.ts). */
const MAILBOX_ON: Record<string, string[]> = {
  "/grievance": ["grievance"],
  "/contact": ["support", "privacy", "grievance"],
  "/terms": ["support"],
  "/privacy": ["privacy"],
  "/refunds": ["support"],
};

const MAILBOXES = ["support", "grievance", "privacy"];

const PLACEHOLDER = /\[(Registered company name|Registered office address[^\]]*|Name of the Grievance Officer|Designation of the Grievance Officer|Grievance Officer's phone number)\]/;
const UNFILLED = /\{(legalName|registeredOffice|grievanceOfficer|grievanceDesignation|grievancePhone|mailDomain)\}/;

/** Text as the page shows it: entities decoded, whitespace collapsed. */
function plain(text: string): string {
  return text
    .replace(/&#x27;|&#39;|&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ");
}

test(...check("seo.legal.details", "DEC-112 a: /grievance names the company, office, Grievance Officer, designation and phone from runtime config; no legal page shows a placeholder or an unfilled {token}", async ({ crawler }) => {
  const problems = await collect(LEGAL_PAGES, async (path) => {
    const snap = await crawler.snapshot(path);
    if (snap.status !== 200) return `${path}: status ${snap.status}`;
    const found: string[] = [];
    const text = plain(snap.text);
    const body = plain(snap.body);
    const placeholder = PLACEHOLDER.exec(body);
    if (placeholder) found.push(`${path}: placeholder "${placeholder[0]}"`);
    const unfilled = UNFILLED.exec(body);
    if (unfilled) found.push(`${path}: unfilled "${unfilled[0]}"`);
    if (path === "/grievance") {
      const want: Array<[string, string]> = [
        ["company name", LEGAL.name],
        ["registered office", LEGAL.registeredOffice],
        ["officer and designation", `${LEGAL.grievanceOfficer}, ${LEGAL.grievanceDesignation}`],
        ["phone", `Phone: ${LEGAL.grievancePhone}`],
      ];
      for (const [label, value] of want) if (!text.includes(value)) found.push(`${path}: no ${label} "${value}"`);
    }
    if ((path === "/contact" || path === "/terms") && !text.includes(LEGAL.name)) {
      found.push(`${path}: does not name the company "${LEGAL.name}"`);
    }
    return found;
  });
  expect(problems).toEqual([]);
}));

test(...check("seo.legal.approved", "DEC-09: with counsel's approval on file (NIVAS_LEGAL_APPROVED_ON) no legal or company page shows the draft notice", async ({ crawler }) => {
  const problems = await collect([...LEGAL_PAGES, "/cookies", "/listing-policy", "/about"], async (path) => {
    const snap = await crawler.snapshot(path);
    if (snap.status !== 200) return `${path}: status ${snap.status}`;
    return /pending legal review/i.test(snap.text) ? `${path}: shows the draft notice` : [];
  });
  expect(problems).toEqual([]);
}));

test(...check("seo.legal.mailto", "DEC-112 a: every mailto: on the legal pages and the home page is support@, grievance@ or privacy@ the mail domain (NIVAS_MAIL_DOMAIN), and each page links its mailboxes", async ({ crawler }) => {
  const problems = await collect([...LEGAL_PAGES, "/"], async (path) => {
    const snap = await crawler.snapshot(path);
    if (snap.status !== 200) return `${path}: status ${snap.status}`;
    const found: string[] = [];
    const linked = new Set<string>();
    for (const anchor of snap.anchors.filter((a) => /^mailto:/i.test(a.href))) {
      const address = decodeURIComponent(anchor.href.replace(/^mailto:/i, "").split("?")[0]).toLowerCase();
      const [local, domain] = address.split("@");
      if (domain !== LEGAL.mailDomain) found.push(`${path}: mailto:${address} is not at ${LEGAL.mailDomain}`);
      else if (!MAILBOXES.includes(local)) found.push(`${path}: mailto:${address} is not one of ${MAILBOXES.join(", ")}`);
      else linked.add(local);
    }
    for (const mailbox of MAILBOX_ON[path] ?? []) {
      if (!linked.has(mailbox)) found.push(`${path}: no mailto:${mailbox}@${LEGAL.mailDomain}`);
    }
    return found;
  });
  expect(problems).toEqual([]);
}));
