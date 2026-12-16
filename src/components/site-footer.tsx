import Link from "next/link";

import { CookieSettingsButton } from "@/components/cookie-settings-button";
import { SafetyLink } from "@/components/safety-link";
import { GA_MEASUREMENT_ID } from "@/lib/analytics";
import { launchCityLinks } from "@/lib/launch-cities";
import { LEGAL_DOCUMENTS } from "@/lib/legal/documents";
import { landingPath } from "@/lib/seo/urls";

const LINK = "text-muted-foreground underline-offset-4 hover:text-foreground hover:underline";

/** Flats to rent and to buy in each launch city, as crawlable landing links. */
export function footerCityLinks(limit = 6): { href: string; label: string }[] {
  return launchCityLinks(undefined, limit).flatMap((city) =>
    (["RENT", "SALE"] as const).flatMap((listingType) => {
      const href = landingPath({ listingType, group: "flats", citySlug: city.slug });
      if (!href) return [];
      const label = `Flats ${listingType === "RENT" ? "for rent" : "for sale"} in ${city.name}`;
      return [{ href, label }];
    }),
  );
}

/**
 * The site-wide footer (FE2-09), rendered by the root layout: launch-city
 * rent and buy landings, "Post property free", safety, the company and legal
 * pages, and "Cookie settings" to change the analytics answer. All plain
 * links, so crawlers reach every one.
 */
export function SiteFooter() {
  const cities = footerCityLinks();
  const company = LEGAL_DOCUMENTS.filter((doc) => ["/about", "/contact"].includes(doc.path));
  const legal = LEGAL_DOCUMENTS.filter((doc) => !["/about", "/contact"].includes(doc.path));

  return (
    <footer className="mt-12 border-t bg-muted/30">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <nav aria-label="Homes by city" className="sm:col-span-2">
          <h2 className="mb-3 font-semibold">Homes by city</h2>
          <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            {cities.map((link) => (
              <li key={link.href}>
                <Link href={link.href} className={LINK}>
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Nivas">
          <h2 className="mb-3 font-semibold">Nivas</h2>
          <ul className="space-y-2">
            <li>
              <Link href="/post-property" className={LINK}>
                Post property free
              </Link>
            </li>
            <li>
              <SafetyLink from="footer" className={LINK} />
            </li>
            {company.map((doc) => (
              <li key={doc.path}>
                <Link href={doc.path} className={LINK}>
                  {doc.path === "/about" ? "About us" : doc.title}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Legal">
          <h2 className="mb-3 font-semibold">Legal</h2>
          <ul className="space-y-2">
            {legal.map((doc) => (
              <li key={doc.path}>
                <Link href={doc.path} className={LINK}>
                  {doc.title}
                </Link>
              </li>
            ))}
            {GA_MEASUREMENT_ID && (
              <li>
                <CookieSettingsButton className={`${LINK} cursor-pointer`} />
              </li>
            )}
          </ul>
        </nav>
      </div>
      <div className="border-t">
        <div className="mx-auto max-w-7xl px-4 py-4 text-xs text-muted-foreground">
          © Nivas. Homes to rent and buy across India.
        </div>
      </div>
    </footer>
  );
}
