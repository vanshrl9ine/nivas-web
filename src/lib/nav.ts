/**
 * Which header link is the current page's.
 *
 * At most one: the link whose path is the longest match for the pathname.
 * A plain prefix test lit up both "My listings" (/dashboard) and "Enquiries"
 * (/dashboard/leads) on the enquiries page, and "My listings" on plans and
 * orders, which are not listings. A link may name the sections that belong to
 * it (`sections`); otherwise only its own path and the paths under it do.
 */
export interface NavMatch {
  href: string;
  /** Path prefixes that count as this link, instead of everything under href. */
  sections?: readonly string[];
}

export function activeNavHref(pathname: string, links: readonly NavMatch[]): string | null {
  let best: { href: string; length: number } | null = null;
  for (const link of links) {
    const prefixes = link.sections ?? [link.href];
    for (const candidate of [link.href, ...prefixes]) {
      const matches =
        pathname === candidate ||
        (prefixes.includes(candidate) && pathname.startsWith(`${candidate}/`));
      if (matches && (!best || candidate.length > best.length)) {
        best = { href: link.href, length: candidate.length };
      }
    }
  }
  return best?.href ?? null;
}
