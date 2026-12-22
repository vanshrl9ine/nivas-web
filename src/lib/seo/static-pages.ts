/**
 * Indexable pages with no data behind them, for `/sitemaps/static.xml`
 * (FE1-08). A page is listed only once it ships and is indexable.
 */
import { LEGAL_DOCUMENTS } from "@/lib/legal/documents";
import { SAFETY } from "@/lib/safety";

export type ChangeFrequency = "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";

export interface StaticPage {
  /** Site path, lower case, no trailing slash. */
  path: string;
  changefreq: ChangeFrequency;
}

/**
 * The home page, `/post-property` (FE1-19), every page of fe2's legal and
 * company registry and `/safety` (wave-1 review W1-FE1-3): derived from the
 * registries, so a document added there is listed when it ships. DEC-09 marks
 * an unapproved one with a notice, not noindex, so it is listed too.
 */
export const STATIC_PAGES: readonly StaticPage[] = [
  { path: "/", changefreq: "daily" },
  { path: "/post-property", changefreq: "monthly" },
  ...[...LEGAL_DOCUMENTS, SAFETY].map((doc): StaticPage => ({ path: doc.path, changefreq: "yearly" })),
];
