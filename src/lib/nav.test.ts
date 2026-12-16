import { describe, expect, it } from "vitest";

import { activeNavHref } from "@/lib/nav";

const LINKS = [
  { href: "/search" },
  { href: "/shortlist" },
  { href: "/dashboard", sections: ["/dashboard/listings"] },
  { href: "/dashboard/leads" },
];

describe("activeNavHref", () => {
  it("marks only Enquiries on the enquiries page", () => {
    expect(activeNavHref("/dashboard/leads", LINKS)).toBe("/dashboard/leads");
  });

  it("marks My listings for the dashboard and its listing pages", () => {
    expect(activeNavHref("/dashboard", LINKS)).toBe("/dashboard");
    expect(activeNavHref("/dashboard/listings/new", LINKS)).toBe("/dashboard");
    expect(activeNavHref("/dashboard/listings/abc", LINKS)).toBe("/dashboard");
  });

  it("marks nothing for pages no link stands for", () => {
    expect(activeNavHref("/dashboard/plans", LINKS)).toBeNull();
    expect(activeNavHref("/dashboard/orders/1", LINKS)).toBeNull();
    expect(activeNavHref("/", LINKS)).toBeNull();
  });

  it("matches paths under a plain link, but not lookalikes", () => {
    expect(activeNavHref("/search", LINKS)).toBe("/search");
    expect(activeNavHref("/searches", LINKS)).toBeNull();
  });
});
