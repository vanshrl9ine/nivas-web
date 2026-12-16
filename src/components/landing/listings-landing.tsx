import Link from "next/link";
import type { ReactNode } from "react";

import { Breadcrumbs, crumbsForJsonLd, type Crumb } from "@/components/listing/breadcrumbs";
import { Pager } from "@/components/pager";
import { PropertyCard } from "@/components/property-card";
import { JsonLd } from "@/components/seo/json-ld";
import type { SeoPropertySummary } from "@/lib/api/types-seo";
import { breadcrumbs, graph, itemList } from "@/lib/seo/jsonld";
import { LANDING_PAGE_SIZE } from "@/lib/seo/landing";
import { organicListingPaths } from "@/lib/seo/urls";

export interface LandingLink {
  label: string;
  href: string;
  /** Shown after the label, e.g. a count. */
  note?: string;
}

export interface LandingLinkGroup {
  title: string;
  links: LandingLink[];
}

export interface ListingsLandingProps {
  breadcrumbs: Crumb[];
  heading: string;
  intro: string;
  /** Organic results only: promoted cards never reach the heading, counts or intro. */
  cards: SeoPropertySummary[];
  /** GA `item_list_name`. */
  listName: string;
  /** 1-based page and page count for the anchor pager. */
  page: number;
  totalPages: number;
  hrefFor: (page: number) => string;
  /** Refinements the URL grammar can't express: `/search` links (noindex, disallowed). */
  filterLinks?: LandingLink[];
  linkGroups?: LandingLinkGroup[];
  emptyText?: string;
  /** Slot above the results (FE1-10 puts the promoted top cards here). */
  aboveResults?: ReactNode;
}

/**
 * The shared body of the locality hubs and the rent/buy landings: everything a
 * crawler needs (H1, intro, cards, pager anchors, sibling links) is in the
 * server HTML. No client state; the cards' links are the only islands.
 */
export function ListingsLanding(props: ListingsLandingProps) {
  const { cards, page } = props;
  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8">
      <JsonLd data={graph(breadcrumbs(crumbsForJsonLd(props.breadcrumbs)), itemList(organicListingPaths(cards)))} />
      <header className="space-y-3">
        <Breadcrumbs items={props.breadcrumbs} />
        <h1 className="text-3xl font-bold tracking-tight">{props.heading}</h1>
        <p className="max-w-3xl text-muted-foreground">{props.intro}</p>
        {props.filterLinks && props.filterLinks.length > 0 && (
          <ul aria-label="Refine" className="flex flex-wrap gap-2 pt-1">
            {props.filterLinks.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  rel="nofollow"
                  className="inline-flex rounded-full border px-3 py-1 text-sm hover:bg-accent"
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </header>

      {props.aboveResults}

      {cards.length > 0 ? (
        <section aria-label="Listings">
          <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {cards.map((summary, index) => (
              <li key={summary.id}>
                <PropertyCard
                  summary={summary}
                  position={(page - 1) * LANDING_PAGE_SIZE + index}
                  listName={props.listName}
                  priority={page === 1 && index === 0}
                />
              </li>
            ))}
          </ol>
          <Pager page={page} total={props.totalPages} hrefFor={props.hrefFor} />
        </section>
      ) : (
        <p className="rounded-lg border border-dashed p-10 text-center text-muted-foreground">
          {props.emptyText ?? "Nothing is listed here right now."}
        </p>
      )}

      {(props.linkGroups ?? [])
        .filter((group) => group.links.length > 0)
        .map((group) => (
          <nav key={group.title} aria-label={group.title} className="space-y-3">
            <h2 className="text-lg font-semibold">{group.title}</h2>
            <ul className="flex flex-wrap gap-2">
              {group.links.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="inline-flex gap-1 rounded-md border px-3 py-1.5 text-sm hover:bg-accent">
                    <span>{link.label}</span>
                    {link.note && <span className="text-muted-foreground">{link.note}</span>}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
    </div>
  );
}
