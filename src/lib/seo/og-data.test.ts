import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { cityCard, landingCard, listingCard } from "./og-data";

const fetchMock = vi.fn<typeof fetch>();
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("NIVAS_INTERNAL_API_BASE_URL", "http://api.test/");
  vi.stubEnv("NIVAS_INTERNAL_API_KEY", "edge-key");
});
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const LISTING = {
  id: "926c77aa-7754-498b-aecb-9ae8eff2045c",
  ref: "b1r2k0a1",
  slug: "2-bhk-apartment-for-rent-in-koramangala-bengaluru",
  status: "ACTIVE",
  listingType: "RENT",
  propertyType: "APARTMENT",
  title: "Call 9876543210",
  price: 63500,
  bedrooms: 2,
  city: { slug: "bengaluru", name: "Bengaluru" },
  locality: { slug: "bengaluru-koramangala", urlSlug: "koramangala", name: "Koramangala" },
  seller: { type: "OWNER", displayName: "Asha R" },
  images: [
    { url: "http://img.test/b1/2.jpg", position: 1 },
    { url: "http://img.test/b1/1.jpg", og: "http://img.test/b1/og.jpg", position: 0 },
  ],
};

const urls = () => fetchMock.mock.calls.map((call) => String(call[0]));

describe("share image text (FE1-15)", () => {
  it("describes a live listing from fields only, with its og derivative", async () => {
    fetchMock.mockResolvedValue(json(200, LISTING));
    const card = await listingCard("2-bhk-apartment-for-rent-in-koramangala-bengaluru-b1r2k0a1");
    expect(card).toEqual({
      eyebrow: "₹63,500/month",
      title: "2 BHK Apartment for rent",
      subtitle: "Koramangala, Bengaluru",
      photoUrl: "http://img.test/b1/og.jpg",
    });
    expect(JSON.stringify(card)).not.toMatch(/9876543210|Asha/);
  });

  it("has no image for a closed, unknown or non-listing URL", async () => {
    fetchMock.mockResolvedValueOnce(json(410, { code: "listing_gone", status: "RENTED" }));
    expect(await listingCard("x-g0ne0001")).toBeNull();
    fetchMock.mockResolvedValueOnce(json(404, {}));
    expect(await listingCard("x-dr4ft001")).toBeNull();
    expect(await listingCard("926c77aa-7754-498b-aecb-9ae8eff2045c")).toBeNull();
    expect(await listingCard("nothing")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("counts a locality's homes and refuses a moved place", async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/places/resolve")) {
        return json(200, {
          state: "OK",
          city: { slug: "bengaluru", name: "Bengaluru" },
          locality: { slug: "bengaluru-koramangala", urlSlug: "koramangala", name: "Koramangala" },
        });
      }
      return json(200, { results: { content: [], totalElements: 7 }, facets: {} });
    });
    expect(await cityCard("bengaluru", "koramangala")).toEqual({
      title: "Homes in Koramangala, Bengaluru",
      subtitle: "7 homes for rent and sale",
    });
    expect(urls().some((url) => url.includes("localitySlugs=bengaluru-koramangala"))).toBe(true);

    fetchMock.mockReset();
    fetchMock.mockResolvedValue(json(200, { state: "MOVED", city: { slug: "bengaluru", name: "Bengaluru" }, locality: null }));
    expect(await cityCard("bangalore")).toBeNull();
  });

  it("titles a landing with its heading and live count, 404 for a non-canonical facet", async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/places/cities")) return json(200, [{ slug: "bengaluru", name: "Bengaluru", active: true }]);
      if (url.includes("/places/resolve")) return json(200, { state: "OK", city: { slug: "bengaluru", name: "Bengaluru" }, locality: null });
      return json(200, { results: { content: [], totalElements: 14 }, facets: {} });
    });
    expect(await landingCard("rent", "flats-in-bengaluru-by-owner")).toEqual({
      title: "Flats for Rent in Bengaluru by Owner",
      subtitle: "14 homes",
    });
    expect(urls().some((url) => url.includes("sellerType=OWNER"))).toBe(true);
    expect(await landingCard("rent", "plots-in-bengaluru")).toBeNull();
  });
});
