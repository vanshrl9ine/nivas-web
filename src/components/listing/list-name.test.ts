import type { ComponentProps } from "react";
import { describe, expect, it } from "vitest";

import type { ItemListName } from "@/lib/analytics";

import type { ListViewTracker } from "./list-view-tracker";

type TrackerListName = ComponentProps<typeof ListViewTracker>["listName"];

describe("typed list names (W1-FE2-8)", () => {
  it("lets view_item_list carry only a catalogue list name", () => {
    const known: TrackerListName = "similar_homes";
    // @ts-expect-error a free-form name is not an ItemListName; `tsc --noEmit` checks this line.
    const unknown: TrackerListName = "somewhere_else";
    const sameType: ItemListName extends TrackerListName ? (TrackerListName extends ItemListName ? true : false) : false = true;
    expect([known, unknown, sameType]).toEqual(["similar_homes", "somewhere_else", true]);
  });
});
