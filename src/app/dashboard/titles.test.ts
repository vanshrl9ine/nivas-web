import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { Metadata } from "next";
import { describe, expect, it } from "vitest";

import { metadata as dashboard } from "./layout";
import { metadata as orders } from "./orders/layout";
import { metadata as order } from "./orders/[id]/layout";
import { metadata as plans } from "./plans/layout";
import { metadata as newListing } from "./listings/new/layout";
import { metadata as editListing } from "./listings/[id]/layout";

type Title = { default: string; template: string };

/** What Next puts in <title>: the nearest parent template around the page's own title. */
function rendered(own: Metadata["title"], parentTemplate: string): string {
  const text = typeof own === "string" ? own : (own as Title).default;
  return parentTemplate.replace("%s", text);
}

describe("seller page titles, one pattern '{Page} | Nivas' (PM-SELLER-12)", () => {
  it("gives every dashboard page the site's template", () => {
    const template = (dashboard.title as Title).template;
    expect(template).toBe("%s | Nivas");
    expect(rendered(plans.title, template)).toBe("Plans | Nivas");
    expect(rendered(newListing.title, template)).toBe("New listing | Nivas");
    expect(rendered(editListing.title, template)).toBe("Edit listing | Nivas");
    expect(rendered(orders.title, template)).toBe("Orders and invoices | Nivas");
  });

  it("keeps the template for an order, so it never reads just 'Order'", () => {
    expect(orders.title).toEqual({ default: "Orders and invoices", template: "%s | Nivas" });
    expect(rendered(order.title, (orders.title as Title).template)).toBe("Order | Nivas");
  });

  it("uses '| Nivas' in the hand-written error and gone pages too", () => {
    const root = join(__dirname, "../..");
    const globalError = readFileSync(join(root, "app/global-error.tsx"), "utf8");
    const gone = readFileSync(join(root, "lib/errors/gone-page.ts"), "utf8");
    expect(globalError).toContain("<title>Something went wrong | Nivas</title>");
    expect(gone).toContain("<title>This home is no longer available | Nivas</title>");
    expect(globalError + gone).not.toContain("— Nivas");
  });
});
