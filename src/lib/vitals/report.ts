/**
 * Web Vitals field data (F-35): one GA `web_vitals` event per Core Web Vital
 * the browser measures on a page load.
 *
 * Only the page's template goes with it (`page_type`, from the path alone);
 * never the path itself or its query string. Metrics Next.js adds of its own
 * (hydration and route-change timings) are not sent.
 */

import { analyticsConsentGranted, track } from "@/lib/analytics";
import type { AnalyticsEvents } from "@/lib/analytics/events";
import { pageContext } from "@/lib/analytics/page";

export type VitalsEvent = AnalyticsEvents["web_vitals"];
type MetricName = VitalsEvent["metric_name"];
type Rating = VitalsEvent["rating"];

const METRICS: ReadonlySet<string> = new Set<MetricName>(["LCP", "INP", "CLS", "FCP", "TTFB"]);
const RATINGS: ReadonlySet<string> = new Set<Rating>(["good", "needs-improvement", "poor"]);

/** What `useReportWebVitals` hands over; only the fields we send. */
export interface VitalsMetric {
  name: string;
  value: number;
  rating?: string;
  id: string;
  navigationType?: string;
}

/**
 * The event for `metric` measured on `pathname`, or null for a metric we do
 * not report (or one without a rating). Times are whole milliseconds; CLS keeps four decimals so the
 * 0.1 threshold stays readable.
 */
export function vitalsEvent(metric: VitalsMetric, pathname: string): VitalsEvent | null {
  if (!METRICS.has(metric.name) || !Number.isFinite(metric.value)) return null;
  // Every web-vitals version Next ships rates its metrics; never guess one.
  if (!RATINGS.has(metric.rating ?? "")) return null;
  const name = metric.name as MetricName;
  const value =
    name === "CLS" ? Math.round(metric.value * 10_000) / 10_000 : Math.round(metric.value);
  const event: VitalsEvent = {
    metric_name: name,
    value,
    rating: metric.rating as Rating,
    page_type: pageContext(pathname.split(/[?#]/)[0] || "/").page_type,
    metric_id: metric.id,
  };
  if (metric.navigationType) event.navigation_type = metric.navigationType;
  return event;
}

/**
 * Sends `metric`, measured on `pathname`, as a `web_vitals` event. Field data
 * is analytics storage, so nothing leaves the browser until the visitor has
 * allowed analytics cookies. Returns whether an event went out.
 */
export function sendVitals(metric: VitalsMetric, pathname: string): boolean {
  if (!analyticsConsentGranted()) return false;
  const event = vitalsEvent(metric, pathname);
  if (!event) return false;
  track("web_vitals", event);
  return true;
}
