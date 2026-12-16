/**
 * Indexable pages with no data behind them, for `/sitemaps/static.xml`
 * (FE1-08). A page is listed only once it ships and is indexable; fe2 asks fe1
 * to add its pages (legal, `/about`, `/contact`, `/safety`) as they land, and
 * FE1-19 adds `/post-property`.
 */
export type ChangeFrequency = "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";

export interface StaticPage {
  /** Site path, lower case, no trailing slash. */
  path: string;
  changefreq: ChangeFrequency;
}

export const STATIC_PAGES: readonly StaticPage[] = [{ path: "/", changefreq: "daily" }];
