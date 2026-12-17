/**
 * Lead attribution for promoted clicks (§3.11): after a click on a promoted
 * card, the card's token is kept in this tab for 30 minutes, and an enquiry or
 * contact reveal on that same listing sends it as `promotionToken`.
 *
 * sessionStorage, so it never outlives the tab and is never shared across
 * tabs; the token carries no personal data.
 */

const STORAGE_KEY = "nivas.promotion-clicks";
export const ATTRIBUTION_WINDOW_MS = 30 * 60 * 1000;
const MAX_RECORDS = 10;

interface ClickRecord {
  listingId: string;
  token: string;
  at: number;
}

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

function read(store: Storage): ClickRecord[] {
  try {
    const parsed: unknown = JSON.parse(store.getItem(STORAGE_KEY) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (record): record is ClickRecord =>
        typeof record === "object" &&
        record !== null &&
        typeof record.listingId === "string" &&
        typeof record.token === "string" &&
        typeof record.at === "number",
    );
  } catch {
    return [];
  }
}

/** Remembers a click on a promoted card for `listingId`. */
export function recordPromotedClick(listingId: string, token: string, now = Date.now()): void {
  const store = storage();
  if (!store) return;
  const kept = read(store).filter(
    (record) => record.listingId !== listingId && now - record.at < ATTRIBUTION_WINDOW_MS,
  );
  try {
    store.setItem(
      STORAGE_KEY,
      JSON.stringify([...kept, { listingId, token, at: now }].slice(-MAX_RECORDS)),
    );
  } catch {
    // Storage full or blocked: the lead is simply not attributed.
  }
}

/**
 * The token to send with an enquiry or reveal on `listingId`, if a promoted
 * card for it was clicked in this tab within 30 minutes. Not consumed: an
 * enquiry and a reveal on the same listing both carry it.
 */
export function takePromotionToken(listingId: string, now = Date.now()): string | undefined {
  const store = storage();
  if (!store) return undefined;
  const record = read(store).find((candidate) => candidate.listingId === listingId);
  if (!record || now - record.at >= ATTRIBUTION_WINDOW_MS || now < record.at) return undefined;
  return record.token;
}
