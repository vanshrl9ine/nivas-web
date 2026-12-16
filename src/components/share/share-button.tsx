"use client";

/**
 * Share a page (F-21): Web Share API on phones, a Copy link / WhatsApp / email
 * menu on desktop; the shared URL is the canonical plus `utm_source=share`.
 *
 * Contract (backlog §1.4), consumed by fe2's sticky bar overflow. Stub
 * (FE1-00): renders nothing until FE1-15.
 */
export interface ShareButtonProps {
  /** The canonical URL of the page, absolute. */
  url: string;
  title: string;
  /** GA `share.content_type`, e.g. "listing", "locality", "landing". */
  contentType: string;
  /** GA `share.item_id`: the listing id or the page path; never personal data. */
  itemId: string;
}

export function ShareButton(props: ShareButtonProps) {
  void props;
  return null;
}
