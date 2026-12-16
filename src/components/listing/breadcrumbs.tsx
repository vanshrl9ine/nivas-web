import Link from "next/link";
import { ChevronRight } from "lucide-react";

/** One step of a trail; the last one is the current page and has no link. */
export interface Crumb {
  name: string;
  href?: string;
}

/** Visible breadcrumbs (Home › City › Locality › page). The JSON-LD twin is built from the same items. */
export function Breadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
      <ol className="flex flex-wrap items-center gap-1">
        {items.map((item, index) => (
          <li key={`${index}-${item.name}`} className="flex items-center gap-1">
            {index > 0 && <ChevronRight className="size-3.5" aria-hidden />}
            {item.href && index < items.length - 1 ? (
              <Link href={item.href} className="hover:text-foreground hover:underline">
                {item.name}
              </Link>
            ) : (
              <span aria-current={index === items.length - 1 ? "page" : undefined} className="text-foreground">
                {item.name}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** The same trail for `breadcrumbs()` in JSON-LD: one source for the visible and structured crumbs. */
export function crumbsForJsonLd(items: Crumb[]): { name: string; path?: string }[] {
  return items.map((item) => (item.href ? { name: item.name, path: item.href } : { name: item.name }));
}
