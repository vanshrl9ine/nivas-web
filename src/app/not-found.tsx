import type { Metadata } from "next";

import { ErrorPageBody } from "@/components/errors/error-page-body";
import { NotFoundTracker } from "@/components/errors/not-found-tracker";
import type { PlaceCity } from "@/lib/api/types-seo";
import { pickCityLinks } from "@/lib/launch-cities";
import { getCities } from "@/lib/server/api";

// Next adds `noindex` to every not-found response itself.
export const metadata: Metadata = { title: "Page not found" };

/** The registry's active cities, or null when it can't be read: a 404 must never fail. */
async function activeCities(): Promise<PlaceCity[] | null> {
  try {
    const result = await getCities();
    return result.ok ? result.data : null;
  } catch {
    return null;
  }
}

/**
 * The branded 404 (FE2-02): unknown URLs and every `notFound()` without a
 * closer not-found page. Inside the root layout, so the header and footer
 * stay; a search box, the launch cities and home. No promotion (PL-11).
 */
export default async function NotFound() {
  const cities = pickCityLinks(await activeCities());
  return (
    <>
      <NotFoundTracker />
      <ErrorPageBody
        eyebrow="Error 404"
        heading="We couldn't find that page"
        message={
          <p>
            The link may be mistyped, or the page may have moved. Search for a home, or browse a
            city below.
          </p>
        }
        cities={cities}
      />
    </>
  );
}
