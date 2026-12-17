import { describe, expect, it, vi } from "vitest";

import type { ListingResolve } from "@/lib/api/types-seo";

import { decide, normalisePath, withoutFirstPage, type CitiesResolver, type PlaceResolver, type Resolver } from "./normalise";
import { listingPageRedirect, parseListingSegment } from "./urls";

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

  it("lets the page decide on a resolver failure; a bare ref's NOT_FOUND or a non-listing gets the 404 page (PM-SEEKER-05)", async () => {
    expect(await decide(get("/properties/dr4ft001"), resolver({ state: "NOT_FOUND" }))).toEqual({ kind: "not-found-page" });
    expect(await decide(get(CANONICAL), resolver(null))).toEqual({ kind: "next" });
    const resolve = resolver(LIVE);
    expect(await decide(get("/properties/not-a-listing"), resolve)).toEqual({ kind: "not-found-page" });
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

describe("slug changes with two caches (wave-1 review W1-FE1-2)", () => {
  const OLD = { ...LIVE, slug: "2-bhk-independent-house-for-sale-in-koramangala-bengaluru" } as ListingResolve;
  const NEW = LIVE;
  const pathOf = (listing: ListingResolve) => `/properties/${listing.slug}-${listing.ref}`;

  /** The proxy's resolver: `cached` until asked for a fresh answer, which is `current`. */
  function twoAnswers(cached: ListingResolve, current: ListingResolve | null) {
    return vi.fn<Resolver>(async (_key, options) => (options?.fresh ? current : cached));
  }

  /**
   * Follows one browser's redirects through proxy and page: the proxy decides,
   * then the page (holding `pageData`) either renders or 308s. Returns the
   * paths visited, ending at the one that rendered.
   */
  async function follow(start: string, resolve: Resolver, pageData: ListingResolve): Promise<string[]> {
    const seen = [start];
    let path = start;
    for (let hop = 0; hop < 6; hop++) {
      const decision = await decide(get(path), resolve);
      if (decision.kind === "redirect") {
        path = decision.pathname;
      } else {
        const segment = parseListingSegment(path.split("/")[2])!;
        const next = listingPageRedirect(segment, pageData);
        if (!next) return seen;
        path = next;
      }
      if (seen.includes(path)) throw new Error(`redirect cycle: ${[...seen, path].join(" -> ")}`);
      seen.push(path);
    }
    throw new Error(`no answer after 6 hops: ${seen.join(" -> ")}`);
  }

  it("never bounces between a stale proxy answer and a fresh page", async () => {
    // Proxy cache still on the old slug, the page already on the new one.
    expect(await follow(pathOf(NEW), twoAnswers(OLD, NEW), NEW)).toEqual([pathOf(NEW)]);
    // The old URL renders (canonical to the new one) until the proxy's entry expires.
    expect(await follow(pathOf(OLD), twoAnswers(OLD, NEW), NEW)).toEqual([pathOf(OLD)]);
  });

  it("never bounces between a fresh proxy answer and a stale page", async () => {
    // Proxy on the new slug, the page's data cache still on the old one.
    expect(await follow(pathOf(OLD), twoAnswers(NEW, NEW), OLD)).toEqual([pathOf(OLD), pathOf(NEW)]);
    expect(await follow(pathOf(NEW), twoAnswers(NEW, NEW), OLD)).toEqual([pathOf(NEW)]);
  });

  it("redirects a wrong slug only on a fresh answer, and lets the page answer when that fails", async () => {
    const resolve = twoAnswers(OLD, null);
    expect(await decide(get(pathOf(NEW)), resolve)).toEqual({ kind: "next" });
    expect(resolve).toHaveBeenLastCalledWith({ ref: "k7m2x9qa" }, { fresh: true });
    const confirmed = twoAnswers(OLD, OLD);
    expect(await decide(get(pathOf(NEW)), confirmed)).toMatchObject({ kind: "redirect", pathname: pathOf(OLD) });
  });

  it("asks for nothing fresh when the cached answer matches", async () => {
    const resolve = twoAnswers(NEW, NEW);
    await decide(get(pathOf(NEW)), resolve);
    expect(resolve).toHaveBeenCalledTimes(1);
  });

  it("still sends a bare ref to the full URL from the page", () => {
    expect(listingPageRedirect({ kind: "bare-ref", ref: "k7m2x9qa" }, NEW)).toBe(pathOf(NEW));
    expect(listingPageRedirect({ kind: "slugged", slug: OLD.slug, ref: "k7m2x9qa" }, NEW)).toBeNull();
  });
});

describe("place moves in the proxy (W2-QA2-FE1-5)", () => {
  const places = (map: Record<string, string | null>, failing: string[] = []) =>
    vi.fn<PlaceResolver>(async ({ citySlug, localityUrlSlug }) => {
      const key = localityUrlSlug ? `${citySlug}/${localityUrlSlug}` : citySlug;
      if (failing.includes(key)) return null;
      const path = map[key];
      if (!path) return { state: "NOT_FOUND" };
      const [, , city, locality] = path.split("/");
      return { state: "FOUND", citySlug: city, localityUrlSlug: locality ?? null };
    });
  const none = resolver(null);
  const moves = places({
    gurgaon: "/city/gurugram",
    gurugram: "/city/gurugram",
    bombay: "/city/mumbai",
    "bengaluru/koramangala-6th-block": "/city/bengaluru/koramangala",
    "bengaluru/koramangala": "/city/bengaluru/koramangala",
    "bangalore/koramangala": "/city/bengaluru/koramangala",
  });

  it("308s a city alias or a renamed locality to the current hub, once, with the query kept", async () => {
    expect(await decide(get("/city/gurgaon"), none, moves)).toEqual({ kind: "redirect", status: 308, pathname: "/city/gurugram", search: "" });
    expect(await decide(get("/city/bengaluru/koramangala-6th-block", "?utm_source=mail"), none, moves)).toEqual({
      kind: "redirect",
      status: 308,
      pathname: "/city/bengaluru/koramangala",
      search: "?utm_source=mail",
    });
    expect(await decide(get("/city/bangalore/koramangala"), none, moves)).toMatchObject({ pathname: "/city/bengaluru/koramangala" });
  });

  it("fixes case, slash and the move in the same hop", async () => {
    expect(await decide(get("/City/Bombay/"), none, moves)).toEqual({ kind: "redirect", status: 308, pathname: "/city/mumbai", search: "" });
  });

  it("lets current and unresolvable places through to the page", async () => {
    expect(await decide(get("/city/gurugram"), none, moves)).toEqual({ kind: "next" });
    expect(await decide(get("/city/bengaluru/koramangala"), none, moves)).toEqual({ kind: "next" });
    expect(await decide(get("/city/bombay"), none, places({}, ["bombay"]))).toEqual({ kind: "next" });
    // Only the hubs: other /city paths (OG images and the like) are not resolved.
    const spy = places({});
    await decide(get("/city/pune/baner/opengraph-image"), none, spy);
    await decide(get("/city/pune/opengraph-image-1a2b3c"), none, spy);
    expect(spy).not.toHaveBeenCalled();
  });

  it("answers an unknown city or locality with the site's 404 page (PM-SEEKER-05)", async () => {
    expect(await decide(get("/city/atlantis"), none, moves)).toEqual({ kind: "not-found-page" });
    expect(await decide(get("/city/bengaluru/nowhere"), none, moves)).toEqual({ kind: "not-found-page" });
    // Before any case or slash fix: no hop to a URL that only 404s.
    expect(await decide(get("/City/Atlantis/"), none, moves)).toEqual({ kind: "not-found-page" });
  });

  it("never resolves for writes", async () => {
    const spy = places({ gurgaon: "/city/gurugram" });
    expect(await decide({ method: "POST", pathname: "/city/gurgaon", search: "" }, none, spy)).toEqual({ kind: "next" });
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("hidden listings answer 404 in the proxy (DEC-102, W2-QA2-FE1-6)", () => {
  it("answers 404 for a slugged URL whose resolver answer is a real NOT_FOUND", async () => {
    expect(await decide(get(CANONICAL), resolver({ state: "NOT_FOUND" }))).toEqual({ kind: "not-found" });
    expect(await decide(get(CANONICAL, "?utm_source=mail"), resolver({ state: "NOT_FOUND" }))).toEqual({ kind: "not-found" });
    // Even before a case fix: no hop to a URL that only 404s.
    expect(await decide(get(CANONICAL.toUpperCase().replace("/PROPERTIES/", "/properties/")), resolver({ state: "NOT_FOUND" }))).toEqual({
      kind: "not-found",
    });
  });

  it("answers 404 when the fresh check of a stale slug finds the listing hidden", async () => {
    const stale = { ...LIVE, slug: "1-bhk-apartment-for-rent-in-koramangala-bengaluru" } as ListingResolve;
    const resolve = vi.fn<Resolver>(async (_key, options) => (options?.fresh ? { state: "NOT_FOUND" } : stale));
    expect(await decide(get(CANONICAL), resolve)).toEqual({ kind: "not-found" });
  });

  it("fails open: a timeout or 5xx (null) still goes to the page", async () => {
    expect(await decide(get(CANONICAL), resolver(null))).toEqual({ kind: "next" });
  });
});

describe("unknown listing URLs get the site's 404 page (PM-SEEKER-05)", () => {
  it("answers a bare ref or a legacy id that the resolver doesn't know", async () => {
    expect(await decide(get("/properties/zzzzzzzz"), resolver({ state: "NOT_FOUND" }))).toEqual({ kind: "not-found-page" });
    expect(await decide(get("/properties/3931768f-a01a-4a73-b702-5efd908b391c"), resolver({ state: "NOT_FOUND" }))).toEqual({
      kind: "not-found-page",
    });
  });

  it("answers a segment that can't be a listing without asking the resolver", async () => {
    const resolve = resolver(LIVE);
    expect(await decide(get("/properties/not_a_listing"), resolve)).toEqual({ kind: "not-found-page" });
    expect(resolve).not.toHaveBeenCalled();
  });

  it("still fails open for a bare ref when the lookup fails", async () => {
    expect(await decide(get("/properties/zzzzzzzz"), resolver(null))).toEqual({ kind: "next" });
  });
});

describe("landings resolve their place in the proxy (PM-ADMIN-SEO-03, PM-SEEKER-05)", () => {
  const cities = vi.fn<CitiesResolver>(async () => ["bengaluru", "mumbai", "new-delhi", "delhi"]);
  const landingPlaces = (failing: string[] = []) =>
    vi.fn<PlaceResolver>(async ({ citySlug, localityUrlSlug }) => {
      const key = localityUrlSlug ? `${citySlug}/${localityUrlSlug}` : citySlug;
      if (failing.includes(key)) return null;
      const known: Record<string, [string, string | null]> = {
        bengaluru: ["bengaluru", null],
        bangalore: ["bengaluru", null],
        "bengaluru/koramangala": ["bengaluru", "koramangala"],
        "bangalore/koramangala": ["bengaluru", "koramangala"],
        "bengaluru/koramangala-6th-block": ["bengaluru", "koramangala"],
        mumbai: ["mumbai", null],
      };
      const place = known[key];
      return place ? { state: "FOUND", citySlug: place[0], localityUrlSlug: place[1] } : { state: "NOT_FOUND" };
    });
  const none = resolver(null);

  it("sends a city alias with a case, slash or page=1 fix to the landing in one 308", async () => {
    expect(await decide(get("/rent/2-BHK-flats-in-Bangalore/"), none, landingPlaces(), cities)).toEqual({
      kind: "redirect",
      status: 308,
      pathname: "/rent/2-bhk-flats-in-bengaluru",
      search: "",
    });
    expect(await decide(get("/buy/flats-in-koramangala-bangalore", "?page=1"), none, landingPlaces(), cities)).toEqual({
      kind: "redirect",
      status: 308,
      pathname: "/buy/flats-in-koramangala-bengaluru",
      search: "",
    });
    expect(await decide(get("/rent/flats-in-koramangala-6th-block-bengaluru", "?page=2&utm_source=mail"), none, landingPlaces(), cities)).toEqual({
      kind: "redirect",
      status: 308,
      pathname: "/rent/flats-in-koramangala-bengaluru",
      search: "?page=2&utm_source=mail",
    });
  });

  it("lands in one hop: the target of every redirect is answered with next", async () => {
    for (const [path, search] of [
      ["/rent/2-BHK-flats-in-Bangalore/", ""],
      ["/buy/flats-in-koramangala-bangalore", "?page=1"],
      ["/Rent/Flats-In-Mumbai/", "?page=1"],
    ]) {
      const first = await decide(get(path, search), none, landingPlaces(), cities);
      expect(first.kind).toBe("redirect");
      if (first.kind !== "redirect") continue;
      expect(await decide(get(first.pathname, first.search), none, landingPlaces(), cities)).toEqual({ kind: "next" });
    }
  });

  it("keeps a 301 when only case, slash or page=1 change", async () => {
    expect(await decide(get("/rent/flats-in-mumbai/", "?page=1"), none, landingPlaces(), cities)).toEqual({
      kind: "redirect",
      status: 301,
      pathname: "/rent/flats-in-mumbai",
      search: "",
    });
    expect(await decide(get("/rent/flats-in-mumbai"), none, landingPlaces(), cities)).toEqual({ kind: "next" });
  });

  it("answers an unknown place, a facet outside the grammar or a refused page with the site's 404 page", async () => {
    expect(await decide(get("/rent/flats-in-atlantis"), none, landingPlaces(), cities)).toEqual({ kind: "not-found-page" });
    expect(await decide(get("/rent/flats-in-nowhere-bengaluru"), none, landingPlaces(), cities)).toEqual({ kind: "not-found-page" });
    expect(await decide(get("/rent/castles-in-bengaluru"), none, landingPlaces(), cities)).toEqual({ kind: "not-found-page" });
    expect(await decide(get("/rent/flats-in-bengaluru", "?page=0"), none, landingPlaces(), cities)).toEqual({ kind: "not-found-page" });
    expect(await decide(get("/rent/flats-in-bengaluru", "?page=2&page=3"), none, landingPlaces(), cities)).toEqual({ kind: "not-found-page" });
  });

  it("fails open when the cities or a place can't be looked up", async () => {
    const noCities = vi.fn<CitiesResolver>(async () => null);
    expect(await decide(get("/rent/flats-in-bangalore"), none, landingPlaces(), noCities)).toEqual({ kind: "next" });
    expect(await decide(get("/rent/flats-in-bangalore"), none, landingPlaces(["bangalore"]), cities)).toEqual({ kind: "next" });
    expect(await decide(get("/rent/flats-in-bangalore/"), none, landingPlaces(["bangalore"]), cities)).toEqual({
      kind: "redirect",
      status: 301,
      pathname: "/rent/flats-in-bangalore",
      search: "",
    });
  });

  it("leaves the share images and writes alone", async () => {
    const spy = landingPlaces();
    expect(await decide(get("/rent/flats-in-bangalore/opengraph-image"), none, spy, cities)).toEqual({ kind: "next" });
    expect(await decide({ method: "POST", pathname: "/rent/flats-in-bangalore", search: "" }, none, spy, cities)).toEqual({ kind: "next" });
    expect(spy).not.toHaveBeenCalled();
  });
});

