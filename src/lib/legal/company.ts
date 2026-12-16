import { siteUrl } from "@/lib/seo/urls";

/**
 * Who runs Nivas, as the legal pages state it. The bracketed values are for
 * counsel and the company to fill in before launch; every page that shows
 * them carries the DRAFT notice until then (DEC-09).
 */
export const COMPANY = {
  brand: "Nivas",
  legalName: "[Registered company name]",
  registeredOffice: "[Registered office address, city, PIN code]",
  grievanceOfficer: "[Name of the Grievance Officer]",
  /** Grievances acknowledged within this many hours (IT Rules 2021, rule 3(2)). */
  acknowledgeHours: 24,
  /** Grievances resolved within this many days. */
  resolveDays: 15,
} as const;

/** The site's own host, e.g. "nivas.example", for the addresses below. */
export function siteHost(): string {
  try {
    return new URL(siteUrl()).host;
  } catch {
    return "nivas.example";
  }
}

/** `support@{host}`, `grievance@{host}`, `privacy@{host}`. */
export function mailbox(name: "support" | "grievance" | "privacy"): string {
  return `${name}@${siteHost()}`;
}
