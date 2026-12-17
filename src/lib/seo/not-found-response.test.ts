import { describe, expect, it } from "vitest";

import { listingNotFoundResponse } from "./not-found-response";

describe("listingNotFoundResponse (DEC-102)", () => {
  it("is a 404 that is never indexed or stored, and says nothing about the listing", async () => {
    const response = listingNotFoundResponse();
    expect(response.status).toBe(404);
    expect(response.headers.get("X-Robots-Tag")).toBe("noindex");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
    const html = await response.text();
    expect(html).toContain('<meta name="robots" content="noindex">');
    expect(html).toContain('href="/search"');
    expect(html).not.toMatch(/<script|https?:\/\/|report|fraud|review/i);
  });
});
