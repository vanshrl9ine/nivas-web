import type { Metadata } from "next";

import { ErrorPageBody } from "@/components/errors/error-page-body";
import { NotFoundTracker } from "@/components/errors/not-found-tracker";
import { launchCityLinks } from "@/lib/launch-cities";

// Next adds `noindex` to every not-found response itself.
export const metadata: Metadata = { title: "Page not found" };

/**
 * The branded 404 (FE2-02): unknown URLs and every `notFound()` without a
 * closer not-found page. Inside the root layout, so the header and footer
 * stay; a search box, the launch cities and home. No promotion (PL-11).
 *
 * It asks the API for nothing: this page is part of every route's tree, and
 * a 404 must render even when the API is down.
 */
export default function NotFound() {
  return (
    <>
      <NotFoundTracker />
      <ErrorPageBody
        eyebrow="Error 404"
        heading="We couldn't find that page"
        message={
          <p>
            The link may be mistyped, or the page may have moved. Search for a home, or browse a city
            below.
          </p>
        }
        cities={launchCityLinks()}
      />
    </>
  );
}
