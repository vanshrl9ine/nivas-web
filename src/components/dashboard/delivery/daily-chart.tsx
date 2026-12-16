"use client";

import { useState } from "react";

import type { DeliveryDay } from "@/lib/api/types";
import { chartMax, dayLabel, formatDay } from "@/lib/delivery";
import { cn } from "@/lib/utils";

/**
 * Impressions per day as thin bars on one baseline. One series, so no
 * legend; hovering or focusing a day names its figures above the chart,
 * days the listing was not live are marked "not live" in text under their
 * bar, and the table below the chart carries every number.
 */
export function DailyChart({ days, label }: { days: DeliveryDay[]; label: string }) {
  const [active, setActive] = useState<number | null>(null);
  if (days.length === 0) return null;
  const max = chartMax(days);
  const shown = active === null ? null : days[active];

  return (
    <figure className="space-y-2">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
        <span className="font-medium">Impressions per day</span>
        <span className="text-muted-foreground" aria-live="polite">
          {shown ? dayLabel(shown) : `Up to ${max.toLocaleString("en-IN")} a day`}
        </span>
      </figcaption>
      <div
        className="flex h-28 items-end gap-0.5 border-b border-border"
        role="group"
        aria-label={label}
        onMouseLeave={() => setActive(null)}
      >
        {days.map((day, index) => (
          <button
            key={day.day}
            type="button"
            className="group flex h-full max-w-8 min-w-0 flex-1 flex-col justify-end focus-visible:outline-none"
            aria-label={dayLabel(day)}
            onMouseEnter={() => setActive(index)}
            onFocus={() => setActive(index)}
            onBlur={() => setActive(null)}
          >
            <span
              className={cn(
                "block w-full rounded-t-[4px]",
                day.eligible ? "bg-primary/80" : "bg-muted-foreground/30",
                active === index && "bg-primary",
                "group-focus-visible:ring-2 group-focus-visible:ring-ring",
              )}
              style={{
                height: `${Math.max(day.impressions > 0 ? 2 : 0, (day.impressions / max) * 100)}%`,
              }}
            />
          </button>
        ))}
      </div>
      <div className="flex justify-between text-[11px] text-muted-foreground">
        <span>{formatDay(days[0].day)}</span>
        {days.length > 1 && <span>{formatDay(days[days.length - 1].day)}</span>}
      </div>
    </figure>
  );
}

/** Every day's figures as a table: the chart's text equivalent. */
export function DailyTable({ days }: { days: DeliveryDay[] }) {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-xs text-muted-foreground underline-offset-4 hover:underline">
        Show daily figures
      </summary>
      <table className="mt-2 w-full text-xs">
        <thead className="text-muted-foreground">
          <tr>
            <th scope="col" className="py-1 text-left font-normal">
              Day
            </th>
            <th scope="col" className="py-1 text-right font-normal">
              Impressions
            </th>
            <th scope="col" className="py-1 text-right font-normal">
              Clicks
            </th>
            <th scope="col" className="py-1 text-right font-normal">
              Enquiries
            </th>
          </tr>
        </thead>
        <tbody>
          {days.map((day) => (
            <tr key={day.day} className="border-t">
              <th scope="row" className="py-1 text-left font-normal">
                {formatDay(day.day)}
                {!day.eligible && <span className="ml-1 text-muted-foreground">(not live)</span>}
              </th>
              <td className="py-1 text-right tabular-nums">{day.impressions}</td>
              <td className="py-1 text-right tabular-nums">{day.clicks}</td>
              <td className="py-1 text-right tabular-nums">{day.leads}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
