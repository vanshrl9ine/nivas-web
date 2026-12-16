import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api/endpoints", () => ({ placementApi: { mine: () => new Promise(() => {}) } }));

import { YourBoosts } from "./your-boosts";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("YourBoosts (W1-FE2-7)", () => {
  it("is left out entirely while paid plans are off", () => {
    vi.stubEnv("NEXT_PUBLIC_PAID_PLANS", "false");
    expect(renderToStaticMarkup(createElement(YourBoosts))).toBe("");
  });

  it("loads the seller's boosts when paid plans are on", () => {
    vi.stubEnv("NEXT_PUBLIC_PAID_PLANS", "true");
    const markup = renderToStaticMarkup(createElement(YourBoosts));
    expect(markup).toContain('data-slot="skeleton"');
    expect(markup).not.toContain("Your boosts");
  });
});
