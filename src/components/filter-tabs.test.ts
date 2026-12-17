import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FilterTabs } from "@/components/filter-tabs";

const options = [
  { value: "all", label: "All" },
  { value: "DRAFT", label: "Drafts" },
] as const;

describe("FilterTabs (FE2-27)", () => {
  const html = renderToStaticMarkup(
    createElement(FilterTabs<"all" | "DRAFT">, {
      label: "Show listings",
      options,
      value: "DRAFT",
      onChange: () => undefined,
    }),
  );

  it("is a named radio group, not a tablist without panels", () => {
    expect(html).toContain('role="radiogroup"');
    expect(html).toContain('aria-label="Show listings"');
    expect(html).not.toContain("tablist");
    expect(html).not.toContain("aria-controls");
  });

  it("marks the chosen filter and keeps only it in the tab order", () => {
    expect(html).toMatch(/aria-checked="false" tabindex="-1"[^>]*>All</);
    expect(html).toMatch(/aria-checked="true" tabindex="0"[^>]*>Drafts</);
  });
});
