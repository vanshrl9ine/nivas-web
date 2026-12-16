import { describe, expect, it } from "vitest";

import { pageTypeFor } from "./page-type";

describe("pageTypeFor", () => {
  it.each([
    ["/", { page_type: "home" }],
    ["/properties/2-bhk-apartment-for-rent-in-koramangala-bengaluru-k7m2x9qa", { page_type: "listing" }],
    ["/city/bengaluru", { page_type: "city" }],
    ["/city/bengaluru/koramangala", { page_type: "locality" }],
    ["/rent/2-bhk-flats-in-bengaluru", { page_type: "landing", landing_template: "facet" }],
    ["/rent/flats-in-bengaluru-by-owner", { page_type: "landing", landing_template: "by_owner" }],
    ["/buy/office-spaces-in-pune", { page_type: "landing", landing_template: "commercial" }],
    ["/search", { page_type: "search" }],
    ["/dashboard/listings", { page_type: "dashboard" }],
    ["/login", { page_type: "auth" }],
    ["/privacy", { page_type: "legal" }],
    ["/enquiries", { page_type: "my_enquiries" }],
    ["/nowhere", { page_type: "other" }],
  ])("%s", (path, expected) => {
    expect(pageTypeFor(path)).toEqual(expected);
  });
});
