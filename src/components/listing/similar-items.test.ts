import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import type { PromotedServeItem, SeoPropertySummary } from "@/lib/api/types-seo";

import { railItems } from "./similar-items";

const home = (id: string) => ({ id }) as SeoPropertySummary;
const paid = (id: string) =>
  ({ placementId: `pl-${id}`, impressionToken: `t-${id}`, listing: home(id) }) as unknown as PromotedServeItem;
const shape = (items: ReturnType<typeof railItems>) =>
  items?.map((item) => (item.kind === "organic" ? item.summary.id : `P:${item.item.listing.id}`));

describe("similar rail items", () => {
  it("needs two organic homes besides the viewed one", () => {
    expect(railItems("v", [home("v"), home("a")], [paid("p")])).toBeNull();
    expect(railItems("v", [], [paid("p"), paid("q")])).toBeNull();
    expect(shape(railItems("v", [home("a"), home("b")], []))).toEqual(["a", "b"]);
  });

  it("puts promoted homes at rail positions 1 and 4 and removes their organic copy", () => {
    const similar = ["a", "b", "p", "c", "d", "e", "f", "g", "h"].map(home);
    expect(shape(railItems("v", similar, [paid("p"), paid("q"), paid("r")]))).toEqual([
      "P:p", "a", "b", "P:q", "c", "d", "e", "f",
    ]);
  });

  it("never promotes the viewed listing or the same home twice, and caps the rail at 8", () => {
    const similar = Array.from({ length: 12 }, (_, i) => home(`o${i}`));
    const items = railItems("v", similar, [paid("v"), paid("p"), paid("p")]);
    expect(shape(items)).toEqual(["P:p", "o0", "o1", "o2", "o3", "o4", "o5", "o6"]);
    expect(items?.filter((item) => item.kind === "promoted").map((item) => item.kind === "promoted" && item.position)).toEqual([1]);
  });

  it("appends promoted homes after a short organic list", () => {
    expect(shape(railItems("v", [home("a"), home("b")], [paid("p"), paid("q")]))).toEqual(["P:p", "a", "b", "P:q"]);
  });

  it("labels the rail with About promoted listings once, only when it holds a promoted home (PL-4)", () => {
    const source = readFileSync("src/components/listing/similar-rail.tsx", "utf8");
    expect(source.match(/<AboutPromotedListings\b/g)).toHaveLength(1);
    expect(source).toContain('items.some((entry) => entry.kind === "promoted") && <AboutPromotedListings');
  });
});
