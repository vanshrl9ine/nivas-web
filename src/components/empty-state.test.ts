import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { EmptyState } from "./empty-state";

describe("EmptyState", () => {
  it("explains the page and links to an action", () => {
    const markup = renderToStaticMarkup(
      createElement(
        EmptyState,
        { title: "No notifications yet", action: { href: "/search", label: "Search", name: "x" } },
        "We'll tell you here when a seller replies.",
      ),
    );
    expect(markup).toContain("No notifications yet");
    expect(markup).toContain("We&#x27;ll tell you here when a seller replies.");
    expect(markup).toMatch(/<a[^>]*href="\/search"/);
  });

  it("can stand without an action", () => {
    const markup = renderToStaticMarkup(createElement(EmptyState, { title: "Nothing" }, "Why"));
    expect(markup).not.toContain("<a");
  });
});
