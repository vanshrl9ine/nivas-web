/**
 * Indexable pages with no data behind them, for `/sitemaps/static.xml`
 * (FE1-08). A page is listed only once it ships and is indexable; fe2 asks fe1
 * to add its pages (legal, `/about`, `/contact`, `/safety`) as they land;
 * `/post-property` is FE1-19.
 */
export type ChangeFrequency = "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";

export interface StaticPage {
  /** Site path, lower case, no trailing slash. */
  path: string;
  changefreq: ChangeFrequency;
}

export const STATIC_PAGES: readonly StaticPage[] = [
  { path: "/", changefreq: "daily" },
  // FE1-19: the seller landing.
  { path: "/post-property", changefreq: "monthly" },
  // fe2's pages (FE2-09, FE2-22): 200, indexable and self-canonical.
  { path: "/about", changefreq: "yearly" },
  { path: "/contact", changefreq: "yearly" },
  { path: "/safety", changefreq: "yearly" },
  { path: "/terms", changefreq: "yearly" },
  { path: "/privacy", changefreq: "yearly" },
  { path: "/cookies", changefreq: "yearly" },
  { path: "/listing-policy", changefreq: "yearly" },
  { path: "/refunds", changefreq: "yearly" },
  { path: "/grievance", changefreq: "yearly" },
];
