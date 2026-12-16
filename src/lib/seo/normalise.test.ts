import { describe, expect, it, vi } from "vitest";

import type { ListingResolve } from "@/lib/api/types-seo";

import { decide, normalisePath, withoutFirstPage, type Resolver } from "./normalise";

const LIVE: ListingResolve = {
  state: "LIVE",
  id: "19574e64-c30e-413e-8464-0b9e785fc5af",
  ref: "k7m2x9qa",
  slug: "3-bhk-independent-house-for-sale-in-koramangala-bengaluru",
  citySlug: "bengaluru",
  localityUrlSlug: "koramangala",
  listingType: "SALE",
  propertyType: "INDEPENDENT_HOUSE",
  bedrooms: 3,
};
const CANONICAL = `/properties/${LIVE.slug}-k7m2x9qa`;

const GONE: ListingResolve = {
  state: "GONE",
  id: "3931768f-a01a-4a73-b702-5efd908b391c",
  ref: "g0ne0001",
  slug: "2-bhk-apartment-for-rent-in-koramangala-bengaluru",
  citySlug: "bengaluru",
  localityUrlSlug: "koramangala",
  listingType: "RENT",
  propertyType: "APARTMENT",
  bedrooms: 2,
  status: "RENTED",
  closedAt: "2026-12-15T12:00:00Z",
};

function resolver(outcome: Awaited<ReturnType<Resolver>>) {
  return vi.fn<Resolver>(async () => outcome);
}

const get = (pathname: string, search = "") => ({ method: "GET", pathname, search });

describe("normalisePath", () => {
  it("lowercases the SEO sections and drops trailing slashes", () => {
    expect(normalisePath("/City/Mumbai/")).toBe("/city/mumbai");
    expect(normalisePath("/RENT/2-BHK-Flats-In-Bengaluru")).toBe("/rent/2-bhk-flats-in-bengaluru");
    expect(normalisePath("/search/")).toBe("/search");
    expect(normalisePath("/Dashboard/Listings//")).toBe("/Dashboard/Listings");
    expect(normalisePath("/")).toBe("/");
  });

  it("never produces a protocol-relative path", () => {
    expect(normalisePath("//evil.example/")).toBe("/evil.example");
  });
});

describe("decide", () => {
  it("fixes case and trailing slash in one 301, keeping the query", async () => {
    const resolve = resolver(null);
    expect(await decide(get("/City/Mumbai/", "?utm_source=x"), resolve)).toEqual({
      kind: "redirect",
      status: 301,
      pathname: "/city/mumbai",
      search: "?utm_source=x",
    });
    expect(await decide(get("/search/"), resolve)).toMatchObject({ kind: "redirect", pathname: "/search" });
    expect(resolve).not.toHaveBeenCalled();
  });

  it("passes clean paths through", async () => {
    expect(await decide(get("/city/mumbai"), resolver(null))).toEqual({ kind: "next" });
    expect(await decide(get("/"), resolver(null))).toEqual({ kind: "next" });
  });

  it("301s a legacy UUID and a bare ref to the slugged URL, query kept", async () => {
    const byId = resolver(LIVE);
    expect(await decide(get(`/properties/${LIVE.id}`), byId)).toMatchObject({
      kind: "redirect",
      pathname: CANONICAL,
    });
    expect(byId).toHaveBeenCalledWith({ id: LIVE.id });

    const byRef = resolver(LIVE);
    expect(await decide(get("/properties/k7m2x9qa", "?utm_source=x"), byRef)).toEqual({
      kind: "redirect",
      status: 301,
      pathname: CANONICAL,
      search: "?utm_source=x",
    });
    expect(byRef).toHaveBeenCalledWith({ ref: "k7m2x9qa" });
  });

  it("301s a wrong or renamed slug, and an upper-case one, in one hop", async () => {
    expect(await decide(get("/properties/old-title-k7m2x9qa"), resolver(LIVE))).toMatchObject({
      kind: "redirect",
      pathname: CANONICAL,
    });
    expect(await decide(get(`/Properties/${LIVE.slug.toUpperCase()}-K7M2X9QA/`), resolver(LIVE))).toMatchObject({
      kind: "redirect",
      pathname: CANONICAL,
    });
  });

  it("lets the canonical URL through", async () => {
    expect(await decide(get(CANONICAL), resolver(LIVE))).toEqual({ kind: "next" });
  });

  it("answers 410 for a closed listing, by any URL form", async () => {
    for (const path of [`/properties/${GONE.slug}-g0ne0001`, "/properties/g0ne0001", `/properties/${GONE.id}`]) {
      const decision = await decide(get(path), resolver(GONE));
      expect(decision).toEqual({
        kind: "gone",
        info: {
          code: "listing_gone",
          ref: "g0ne0001",
          slug: GONE.slug,
          status: "RENTED",
          closedAt: "2026-12-15T12:00:00Z",
          citySlug: "bengaluru",
          localityUrlSlug: "koramangala",
          listingType: "RENT",
          propertyType: "APARTMENT",
          bedrooms: 2,
        },
      });
    }
  });

  it("lets the page decide on NOT_FOUND, a resolver failure, or a segment that isn't a listing", async () => {
    expect(await decide(get("/properties/dr4ft001"), resolver({ state: "NOT_FOUND" }))).toEqual({ kind: "next" });
    expect(await decide(get(CANONICAL), resolver(null))).toEqual({ kind: "next" });
    const resolve = resolver(LIVE);
    expect(await decide(get("/properties/not-a-listing"), resolve)).toEqual({ kind: "next" });
    expect(await decide(get(`${CANONICAL}/opengraph-image`), resolve)).toEqual({ kind: "next" });
    expect(resolve).not.toHaveBeenCalled();
    // Still normalised when the resolver is down.
    expect(await decide(get("/properties/X-K7M2X9QA/"), resolver(null))).toMatchObject({
      kind: "redirect",
      pathname: "/properties/x-k7m2x9qa",
    });
  });

  it("leaves methods other than GET and HEAD alone", async () => {
    const resolve = resolver(LIVE);
    expect(await decide({ method: "POST", pathname: "/City/X/", search: "" }, resolve)).toEqual({ kind: "next" });
    expect(await decide({ method: "HEAD", pathname: "/properties/k7m2x9qa", search: "" }, resolve)).toMatchObject({
      kind: "redirect",
    });
  });
});

describe("first page of a landing (FE1-06)", () => {
  it("drops page=1 and keeps everything else", () => {
    expect(withoutFirstPage("?page=1")).toBe("");
    expect(withoutFirstPage("?sort=price&page=1&utm_source=x")).toBe("?sort=price&utm_source=x");
    expect(withoutFirstPage("?page=2")).toBe("?page=2");
    expect(withoutFirstPage("?page=1&page=2")).toBe("?page=1&page=2");
    expect(withoutFirstPage("")).toBe("");
  });

  it("301s a landing's page=1 to the clean URL in one hop, with the path normalised too", async () => {
    const none = resolver(null);
    expect(await decide(get("/rent/2-bhk-flats-in-bengaluru", "?page=1"), none)).toEqual({
      kind: "redirect",
      status: 301,
      pathname: "/rent/2-bhk-flats-in-bengaluru",
      search: "",
    });
    expect(await decide(get("/Buy/Flats-in-Pune/", "?page=1&sort=price"), none)).toEqual({
      kind: "redirect",
      status: 301,
      pathname: "/buy/flats-in-pune",
      search: "?sort=price",
    });
    expect(await decide(get("/rent/flats-in-pune", "?page=2"), none)).toEqual({ kind: "next" });
    expect(await decide(get("/search", "?page=1"), none)).toEqual({ kind: "next" });
  });
});
