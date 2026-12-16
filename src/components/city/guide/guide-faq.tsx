"use client";

import { track, type PageType } from "@/lib/analytics";

import type { GuideFaqEntry } from "./guide-text";

/**
 * The guide's FAQ (FE1-14) as native `<details>`: the question is the summary
 * and the answer the rest, in the server HTML, and the `FAQPage` JSON-LD is
 * built from the same entries, so the two are equal by construction. Opening
 * a question reports `faq_expanded` with its key, never its text.
 */
export function GuideFaq({ name, pageType, entries }: { name: string; pageType: PageType; entries: GuideFaqEntry[] }) {
  if (entries.length === 0) return null;
  return (
    <section data-faq aria-labelledby="faq" className="space-y-3">
      <h2 id="faq" className="text-xl font-semibold">
        Questions about {name}
      </h2>
      <div className="divide-y rounded-lg border">
        {entries.map((entry) => (
          <details
            key={entry.key}
            className="group px-4 py-3"
            onToggle={(event) => {
              if (event.currentTarget.open) track("faq_expanded", { page_type: pageType, question_key: entry.key });
            }}
          >
            <summary className="cursor-pointer font-medium">{entry.question}</summary>
            <p className="pt-2 text-sm text-muted-foreground">{entry.answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
