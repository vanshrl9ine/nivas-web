import Link from "next/link";

import { Button } from "@/components/ui/button";

/**
 * Previous / "Page n of m" / Next under a paged list. Renders nothing for a
 * single page. Two modes (backlog §1.4):
 *
 * - **Anchor mode** `<Pager page total hrefFor />`: real `<a href>` links that
 *   crawlers follow, for every public list (landings, hubs, `/search`). `page`
 *   is 1-based, `total` is the number of pages and `hrefFor(n)` the URL of page
 *   n (1-based; page 1 must be the clean URL without `?page=`). A server component.
 * - **Button mode** `<Pager page totalPages onPage />`: buttons for client
 *   lists such as the dashboard. `page` is zero-based, as the API's pages are.
 */
export type PagerProps = AnchorPagerProps | ButtonPagerProps;

export interface AnchorPagerProps {
  /** 1-based current page. */
  page: number;
  /** Number of pages. */
  total: number;
  /** URL of page `n` (1-based). */
  hrefFor: (page: number) => string;
  className?: string;
}

export interface ButtonPagerProps {
  /** Zero-based current page. */
  page: number;
  totalPages: number;
  onPage: (page: number) => void;
  className?: string;
}

export function Pager(props: PagerProps) {
  return "hrefFor" in props ? <AnchorPager {...props} /> : <ButtonPager {...props} />;
}

/**
 * Page numbers the anchor pager links to: the first, the last and two either
 * side of the current one; null marks a gap. Every page stays within a few
 * hops of page 1, which keeps deep pages crawlable.
 */
export function pageWindow(current: number, total: number, radius = 2): (number | null)[] {
  const pages: (number | null)[] = [];
  for (let n = 1; n <= total; n += 1) {
    if (n === 1 || n === total || Math.abs(n - current) <= radius) pages.push(n);
    else if (pages[pages.length - 1] !== null) pages.push(null);
  }
  return pages;
}

function AnchorPager({ page, total, hrefFor, className = "mt-6" }: AnchorPagerProps) {
  if (total <= 1) return null;
  const current = Math.min(Math.max(page, 1), total);
  return (
    <nav aria-label="Pages" className={`${className} flex flex-wrap items-center justify-center gap-2`}>
      {current > 1 ? (
        <Button asChild variant="outline" size="sm">
          <Link href={hrefFor(current - 1)} rel="prev">
            Previous
          </Link>
        </Button>
      ) : (
        <Button variant="outline" size="sm" disabled>
          Previous
        </Button>
      )}
      <ol className="flex items-center gap-1">
        {pageWindow(current, total).map((n, index) =>
          n === null ? (
            <li key={`gap-${index}`} aria-hidden className="px-1 text-muted-foreground">
              …
            </li>
          ) : (
            <li key={n}>
              {n === current ? (
                <span aria-current="page" className="inline-flex min-w-8 justify-center rounded-md bg-primary px-2 py-1 text-sm text-primary-foreground">
                  {n}
                </span>
              ) : (
                <Link
                  href={hrefFor(n)}
                  aria-label={`Page ${n}`}
                  className="inline-flex min-w-8 justify-center rounded-md px-2 py-1 text-sm hover:bg-accent"
                >
                  {n}
                </Link>
              )}
            </li>
          ),
        )}
      </ol>
      <span className="sr-only">
        Page {current} of {total}
      </span>
      {current < total ? (
        <Button asChild variant="outline" size="sm">
          <Link href={hrefFor(current + 1)} rel="next">
            Next
          </Link>
        </Button>
      ) : (
        <Button variant="outline" size="sm" disabled>
          Next
        </Button>
      )}
    </nav>
  );
}

function ButtonPager({ page, totalPages, onPage, className = "mt-6" }: ButtonPagerProps) {
  if (totalPages <= 1) return null;
  return (
    <nav aria-label="Pages" className={`${className} flex items-center justify-center gap-2`}>
      <Button variant="outline" size="sm" disabled={page <= 0} onClick={() => onPage(page - 1)}>
        Previous
      </Button>
      <span className="px-3 text-sm text-muted-foreground">
        Page {Math.min(page, totalPages - 1) + 1} of {totalPages}
      </span>
      <Button
        variant="outline"
        size="sm"
        disabled={page >= totalPages - 1}
        onClick={() => onPage(page + 1)}
      >
        Next
      </Button>
    </nav>
  );
}
