"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import Script from "next/script";
import { usePathname, useSearchParams } from "next/navigation";

import { Button } from "@/components/ui/button";
import {
  ANALYTICS_DEBUG,
  GA_MEASUREMENT_ID,
  pageView,
  setAnalyticsConsent,
  untrackedPath,
} from "@/lib/analytics";

const CONSENT_KEY = "nivas.analytics.consent";

/** The window event the footer's "Cookie settings" sends to reopen the banner. */
export const COOKIE_SETTINGS_EVENT = "nivas:cookie-settings";

/** Reopens the cookie banner so the visitor can change their answer (FE2-09). */
export function openCookieSettings(): void {
  window.dispatchEvent(new Event(COOKIE_SETTINGS_EVENT));
}

/**
 * Loads GA4 after hydration, with Consent Mode v2 defaulting to denied.
 *
 * Renders nothing at all without a measurement id, which is how dev and
 * preview builds stay out of the production property. GA's own page_view is
 * off; PageViewTracker sends one per route instead.
 */
export function Analytics() {
  const pathname = usePathname();
  // The admin console never loads GA (F-25); landing elsewhere loads it.
  if (!GA_MEASUREMENT_ID || untrackedPath(pathname)) return null;

  const id = JSON.stringify(GA_MEASUREMENT_ID);
  const debugMode = ANALYTICS_DEBUG ? ", debug_mode: true" : "";
  return (
    <>
      <Script id="ga-consent-defaults" strategy="afterInteractive">
        {`window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
window.gtag = gtag;
var stored = null;
try { stored = localStorage.getItem(${JSON.stringify(CONSENT_KEY)}); } catch (e) {}
gtag('consent', 'default', {
  analytics_storage: stored === 'granted' ? 'granted' : 'denied',
  ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied'
});
gtag('js', new Date());
var ref = '';
try {
  var r = document.referrer || '';
  var o = (r.match(/^[a-z][a-z0-9+.-]*:\\/\\/[^\\/?#]*/i) || [''])[0];
  ref = !o ? '' : o === location.origin ? o + r.slice(o.length).split(/[?#]/)[0] : o + '/';
} catch (e) {}
// GA never sees the query string or a foreign referrer's path (pageView keeps it so).
gtag('set', { page_location: location.origin + location.pathname, page_referrer: ref });
gtag('config', ${id}, { send_page_view: false${debugMode} });`}
      </Script>
      <Script
        id="ga-loader"
        strategy="afterInteractive"
        src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_MEASUREMENT_ID)}`}
      />
      <Suspense fallback={null}>
        <PageViewTracker />
      </Suspense>
      <ConsentBanner />
    </>
  );
}

/** One page_view per client-side route, query string included. */
function PageViewTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const query = searchParams.toString();

  useEffect(() => {
    // pageView keeps only the allow-listed query keys and derives page_type.
    pageView(query ? `${pathname}?${query}` : pathname);
  }, [pathname, query]);

  return null;
}

/**
 * Asks once whether analytics may use cookies. Until the visitor answers, and
 * if they decline, GA runs cookieless: counts without identifying the browser.
 */
function ConsentBanner() {
  const [answered, setAnswered] = useState(true);

  useEffect(() => {
    try {
      // Read after mount: the server cannot know, and guessing would flash.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setAnswered(window.localStorage.getItem(CONSENT_KEY) !== null);
    } catch {
      setAnswered(true);
    }
    const reopen = () => setAnswered(false);
    window.addEventListener(COOKIE_SETTINGS_EVENT, reopen);
    return () => window.removeEventListener(COOKIE_SETTINGS_EVENT, reopen);
  }, []);

  if (answered) return null;

  function answer(granted: boolean) {
    try {
      window.localStorage.setItem(CONSENT_KEY, granted ? "granted" : "denied");
    } catch {
      // Not stored: we ask again next visit, which is the safe direction.
    }
    setAnalyticsConsent(granted);
    setAnswered(true);
  }

  return (
    <div
      role="region"
      aria-label="Analytics cookies"
      // Above the listing page's mobile contact bar while it is shown (FE2-04).
      className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-xl flex-col gap-3 rounded-lg border bg-background p-4 shadow-lg sm:flex-row sm:items-center max-md:[body:has([data-sticky-contact-bar=shown])_&]:bottom-[calc(5.25rem+env(safe-area-inset-bottom))]"
    >
      <p className="flex-1 text-sm text-muted-foreground">
        We use analytics cookies to learn which features help people find homes. No ads, and nothing
        that identifies you to anyone else.{" "}
        <Link href="/cookies" className="underline underline-offset-4">
          Cookie policy
        </Link>
      </p>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={() => answer(false)}>
          Decline
        </Button>
        <Button size="sm" onClick={() => answer(true)}>
          Allow
        </Button>
      </div>
    </div>
  );
}
