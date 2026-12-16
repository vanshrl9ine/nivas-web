import { describe, expect, it } from "vitest";

import { landingTemplate, pageContext, safePagePath, safeReferrer } from "./page";

describe("safePagePath", () => {
  it("drops every query key but campaign tags and page", () => {
    expect(
      safePagePath("/search?q=priya&city=pune&utm_medium=email&gclid=abc&page=3&utm_bogus=1"),
    ).toBe("/search?utm_medium=email&gclid=abc&page=3");
  });

  it("reduces a full URL to its path", () => {
    expect(safePagePath("https://nivas.test/reset-password?token=abc#x")).toBe("/reset-password");
    expect(safePagePath("https://nivas.test")).toBe("/");
  });

  it("replaces the token in /r/{token}", () => {
    expect(safePagePath("/r/v1.abc.def?utm_source=email")).toBe("/r/:token?utm_source=email");
  });
});

describe("safeReferrer", () => {
  it("keeps only the origin of another site", () => {
    expect(safeReferrer("https://mail.example/inbox/123?id=9", "https://nivas.test")).toBe(
      "https://mail.example/",
    );
  });
  it("makes our own referrer safe", () => {
    expect(safeReferrer("https://nivas.test/search?q=x&page=2", "https://nivas.test")).toBe(
      "https://nivas.test/search?page=2",
    );
    expect(safeReferrer("", "https://nivas.test")).toBe("");
    expect(safeReferrer("not a url", "https://nivas.test")).toBe("");
  });
});

describe("pageContext", () => {
  it.each([
    ["/", "home"],
    ["/city/bengaluru", "city"],
    ["/city/bengaluru/koramangala", "locality"],
    ["/rent/flats-in-pune", "landing"],
    ["/properties/2-bhk-apartment-for-rent-in-koramangala-bengaluru-k7m2x9qa", "listing"],
    ["/search?city=pune", "search"],
    ["/post-property", "post_property"],
    ["/safety", "safety"],
    ["/privacy", "legal"],
    ["/enquiries", "my_enquiries"],
    ["/dashboard/orders/1", "dashboard"],
    ["/admin", "dashboard"],
    ["/account", "account"],
    ["/shortlist", "account"],
    ["/alerts/unsubscribe?t=x", "account"],
    ["/login", "auth"],
    ["/reset-password", "auth"],
    ["/compare", "other"],
  ])("%s is %s", (path, type) => {
    expect(pageContext(path).page_type).toBe(type);
  });

  it("names the landing template from the facet", () => {
    expect(pageContext("/rent/2-bhk-flats-in-koramangala-bengaluru")).toEqual({
      page_type: "landing",
      landing_template: "rent_bhk_flats",
    });
    expect(landingTemplate("buy", "plots-in-pune")).toBe("buy_plots");
    expect(landingTemplate("rent", "studio-apartments-in-navi-mumbai-by-owner")).toBe(
      "rent_studio_apartments_by_owner",
    );
    expect(landingTemplate("rent", "office-spaces-in-pune")).toBe("rent_office_spaces");
    expect(landingTemplate("rent", "garbage")).toBeUndefined();
  });
});
