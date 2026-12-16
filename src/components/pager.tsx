import { Button } from "@/components/ui/button";

/**
 * Previous / "Page n of m" / Next under a paged list. `page` is zero-based,
 * as the API's pages are. Renders nothing for a single page.
 */
export function Pager({
  page,
  totalPages,
  onPage,
  className = "mt-6",
}: {
  page: number;
  totalPages: number;
  onPage: (page: number) => void;
  className?: string;
}) {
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
