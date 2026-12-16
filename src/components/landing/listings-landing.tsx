import Link from "next/link";
import { Fragment, type ReactNode } from "react";

import { Breadcrumbs, crumbsForJsonLd, type Crumb } from "@/components/listing/breadcrumbs";
import { Pager } from "@/components/pager";
import { promotedItemProps } from "@/components/listing/island-props";
import { AboutPromotedListings } from "@/components/promoted/about-promoted";
import { PromotedSlot } from "@/components/promoted/promoted-slot";
import { PropertyCard } from "@/components/property-card";
import { JsonLd } from "@/components/seo/json-ld";
import { ShareButton, type ShareButtonProps } from "@/components/share/share-button";
import type { ItemListName } from "@/lib/analytics";
import type { PromotedServeItem, SeoPropertySummary } from "@/lib/api/types-seo";
import { breadcrumbs, graph, itemList, type JsonLdNode } from "@/lib/seo/jsonld";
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
  /** The Share button next to the heading (FE1-15); its title is the heading. */
  share?: Omit<ShareButtonProps, "title">;
  intro: string;
  /** Organic results only: promoted cards never reach the heading, counts or intro. */
  cards: SeoPropertySummary[];
  /** GA `item_list_name`. */
  listName: ItemListName;
  /** 1-based page and page count for the anchor pager. */
  page: number;
  totalPages: number;
  hrefFor: (page: number) => string;
  /**
   * A sibling landing shown under the intro as a followed link, e.g. "Only
   * owner listings" from a base landing to its `-by-owner` twin (FE1-13).
   */
  siblingLink?: LandingLink;
  /** Refinements the URL grammar can't express: `/search` links (noindex, disallowed). */
  filterLinks?: LandingLink[];
  linkGroups?: LandingLinkGroup[];
  emptyText?: string;
  /** Sections after the results and before the link groups, e.g. the locality guide (FE1-14). */
  guide?: ReactNode;
  /** Right under the results, e.g. `NoResultsHelp` on a thin page (FE1-16). */
  help?: ReactNode;
  /** Next to the Share button, e.g. "Get alerts" (FE1-16). */
  actions?: ReactNode;
  /** More nodes for the page's one JSON-LD graph, e.g. the guide's FAQPage. */
  jsonLd?: JsonLdNode[];
  /**
   * Paid placements from `getPromoted()` (FE1-10). Rendered only through
   * fe2's `PromotedSlot` (labelled, counted); they never feed the heading,
   * intro, counts, pager, index decision or ItemList, which use `cards` only.
   */
  promoted?: { top: PromotedServeItem[]; sidebar: PromotedServeItem[] };
}

/** Top cards shown before organic #1 on small screens; the rest wait for organic #5 there. */
export const TOP_ABOVE_ON_MOBILE = 2;
/** Organic index (0-based) after which the third top card shows below 768 px. */
export const MOBILE_TOP_AFTER = 4;
/** Organic index (0-based) after which the spotlight shows inline below 1024 px. */
export const INLINE_SPOTLIGHT_AFTER = 7;

interface Placed {
  item: PromotedServeItem;
  position: number;
}

/**
 * Where each promoted card goes (tech-design §A4.2): every top card above
 * organic #1 from 768 px, but only two there below it and the third after
 * organic #5; the first sidebar item as a sticky spotlight column from
 * 1024 px, inline after organic #8 below. Positions are 1-based over the page.
 */
export function placePromoted(promoted: ListingsLandingProps["promoted"]) {
  const top = (promoted?.top ?? []).slice(0, TOP_ABOVE_ON_MOBILE + 1).map((item, i) => ({ item, position: i + 1 }));
  const spotlightItem = promoted?.sidebar?.[0];
  const spotlight: Placed | null = spotlightItem ? { item: spotlightItem, position: top.length + 1 } : null;
  return { above: top.slice(0, TOP_ABOVE_ON_MOBILE), third: top[TOP_ABOVE_ON_MOBILE] ?? null, spotlight };
}

/**
 * The shared body of the locality hubs and the rent/buy landings: everything a
 * crawler needs (H1, intro, cards, pager anchors, sibling links) is in the
 * server HTML. No client state; the cards' links are the only islands.
 */
export function ListingsLanding(props: ListingsLandingProps) {
  const { cards, page } = props;
  const { above, third, spotlight } = placePromoted(props.promoted);
  const slot = ({ item, position }: Placed, variant: "card" | "spotlight" = "card") => (
    <PromotedSlot item={promotedItemProps(item)} position={position} listName={props.listName} variant={variant} />
  );
  // With fewer organic cards than the insertion point, the card goes after the last one.
  const thirdAfter = Math.min(MOBILE_TOP_AFTER, cards.length - 1);
  const spotlightAfter = Math.min(INLINE_SPOTLIGHT_AFTER, cards.length - 1);
  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8">
      <JsonLd
        data={graph(breadcrumbs(crumbsForJsonLd(props.breadcrumbs)), itemList(organicListingPaths(cards)), props.jsonLd ?? [])}
      />
      <header className="space-y-3">
        <Breadcrumbs items={props.breadcrumbs} />
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="text-3xl font-bold tracking-tight">{props.heading}</h1>
          <div className="flex flex-wrap items-start gap-2">
            {props.actions}
            {props.share && <ShareButton {...props.share} title={props.heading} />}
          </div>
        </div>
        <p className="max-w-3xl text-muted-foreground">{props.intro}</p>
        {props.siblingLink && (
          <p>
            <Link href={props.siblingLink.href} className="text-sm font-medium text-primary hover:underline">
              {props.siblingLink.label} <span aria-hidden="true">→</span>
            </Link>
          </p>
        )}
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

      <div className={spotlight ? "lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-8" : undefined}>
        <div className="space-y-4">
          {/* Once per page, whatever the screen size shows (PL-4); outside every card link. */}
          {(above.length > 0 || third || spotlight) && (
            <div className="flex justify-end">
              <AboutPromotedListings />
            </div>
          )}
          {(above.length > 0 || third) && (
            <section aria-label="Promoted homes" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {above.map((placed) => (
                <div key={placed.item.placementId}>{slot(placed)}</div>
              ))}
              {third && <div className="hidden md:block">{slot(third)}</div>}
            </section>
          )}

          {cards.length > 0 ? (
            <section aria-label="Listings">
              <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {cards.map((summary, index) => (
                  <Fragment key={summary.id}>
                    <li>
                      <PropertyCard
                        summary={summary}
                        position={(page - 1) * LANDING_PAGE_SIZE + index}
                        listName={props.listName}
                        priority={page === 1 && index === 0 && above.length === 0}
                      />
                    </li>
                    {third && index === thirdAfter && <li className="md:hidden">{slot(third)}</li>}
                    {spotlight && index === spotlightAfter && <li className="lg:hidden">{slot(spotlight, "spotlight")}</li>}
                  </Fragment>
                ))}
              </ol>
              <Pager page={page} total={props.totalPages} hrefFor={props.hrefFor} />
            </section>
          ) : (
            <p className="rounded-lg border border-dashed p-10 text-center text-muted-foreground">
              {props.emptyText ?? "Nothing is listed here right now."}
            </p>
          )}
          {props.help}
        </div>

        {spotlight && (
          <aside aria-label="Spotlight" className="hidden lg:block">
            <div className="sticky top-20">{slot(spotlight, "spotlight")}</div>
          </aside>
        )}
      </div>

      {props.guide}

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
