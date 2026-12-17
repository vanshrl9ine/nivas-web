"use client";

import { useReportWebVitals } from "next/web-vitals";

import { ANALYTICS_DEBUG, GA_MEASUREMENT_ID } from "@/lib/analytics";

import { sendVitals, type VitalsMetric } from "./report";

/**
 * The page the visitor landed on. Web Vitals describe that document load, and
 * CLS and INP are only final when the page is hidden, possibly after a
 * client-side navigation, so the template comes from here, not the current URL.
 */
const landingPath = typeof window === "undefined" ? "/" : window.location.pathname;

/** Stable, so the hook subscribes once. */
function report(metric: VitalsMetric): void {
  sendVitals(metric, landingPath);
}

function Reporter() {
  useReportWebVitals(report);
  return null;
}

/**
 * Sends `web_vitals` to GA (F-35). Mounted once in the root layout; renders
 * nothing, and measures nothing where GA is off (dev and preview builds)
 * unless analytics debugging is on.
 */
export function WebVitals() {
  if (!GA_MEASUREMENT_ID && !ANALYTICS_DEBUG) return null;
  return <Reporter />;
}
