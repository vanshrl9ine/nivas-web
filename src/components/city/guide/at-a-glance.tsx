import type { SearchStats } from "@/lib/api/types-seo";

import { asOfText, glanceRows, type GuidePlace } from "./guide-text";

/**
 * "{Place} at a glance" (FE1-14): live counts, median rent by BHK, sale range,
 * owner listings and type mix, all from `/search/stats`, with its date.
 * Renders nothing when nothing is live or the date is unusable.
 */
export function AtAGlance({ place, stats }: { place: GuidePlace; stats: SearchStats }) {
  const date = asOfText(stats.asOf);
  const rows = glanceRows(stats);
  if (!date || rows.length === 0) return null;
  return (
    <section aria-labelledby="at-a-glance" className="space-y-3">
      <h2 id="at-a-glance" className="text-xl font-semibold">
        {place.name} at a glance
      </h2>
      <dl className="grid gap-x-6 gap-y-2 rounded-lg border p-4 text-sm sm:grid-cols-2">
        {rows.map((row) => (
          <div key={row.label} className="flex justify-between gap-4 border-b py-1 last:border-b-0 sm:[&:nth-last-child(2)]:border-b-0">
            <dt className="text-muted-foreground">{row.label}</dt>
            <dd className="text-right font-medium">{row.value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-muted-foreground">From listings live on Nivas as of {date}.</p>
    </section>
  );
}
