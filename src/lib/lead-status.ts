import type { LeadStatus } from "@/lib/api/types";
import { LEAD_STATUSES } from "@/lib/api/types";

/**
 * The enquiry funnel's allowed moves, mirrored from the lead service
 * (`LeadStatus.canTransitionTo`) only to decide what the status menu offers.
 * Forward moves are free, as is a step back within an open lead or reopening a
 * closed one; nothing returns to NEW except a lead wrongly marked as spam, and
 * a spam lead goes back to NEW before it is worked. The API stays the
 * authority: a refused move shows its message.
 */
const LEAD_TRANSITIONS: Record<LeadStatus, readonly LeadStatus[]> = {
  NEW: ["CONTACTED", "QUALIFIED", "CLOSED", "SPAM"],
  CONTACTED: ["QUALIFIED", "CLOSED", "SPAM"],
  QUALIFIED: ["CONTACTED", "CLOSED", "SPAM"],
  CLOSED: ["CONTACTED", "QUALIFIED"],
  SPAM: ["NEW"],
};

export function canMoveLead(from: LeadStatus, to: LeadStatus): boolean {
  return from === to || LEAD_TRANSITIONS[from].includes(to);
}

/** The current status first-in-order plus every status it may move to. */
export function leadStatusOptions(current: LeadStatus): LeadStatus[] {
  return LEAD_STATUSES.filter((status) => canMoveLead(current, status));
}

/**
 * How the lead came in (BE3-03): an enquiry, or a buyer who viewed the
 * seller's number. Null for anything else the API may send.
 */
export function leadSourceLabel(source: string | null | undefined): string | null {
  if (source === "CONTACT_REVEAL") return "Viewed your number";
  if (source === "ENQUIRY") return "Enquiry";
  return null;
}
