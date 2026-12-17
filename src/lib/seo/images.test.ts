import { describe, expect, it } from "vitest";

import { graph, listingGraph } from "./jsonld";
import { imageHosts, isOptimisableImage, publicImageUrl, remotePatternsFor } from "./images";
import { urlsetXml } from "./sitemap-xml";

const ENV = { NIVAS_IMAGE_HOSTS: "media.nivas.in, http://localhost:9110 ,bad host,ftp://x.y" };

describe("image hosts", () => {
  it("parses hosts with optional scheme and port", () => {
    expect(imageHosts(ENV)).toEqual([
      { protocol: "https", hostname: "media.nivas.in", port: "" },
      { protocol: "http", hostname: "localhost", port: "9110" },
    ]);
    expect(remotePatternsFor(ENV)[0]).toEqual({ protocol: "https", hostname: "media.nivas.in", port: "", pathname: "/**" });
    expect(imageHosts({})).toEqual([]);
  });

  it("optimises only listed hosts", () => {
    expect(isOptimisableImage("https://media.nivas.in/a/1.jpg", ENV)).toBe(true);
    expect(isOptimisableImage("http://localhost:9110/__img/x/1.jpg", ENV)).toBe(true);
    expect(isOptimisableImage("http://media.nivas.in/a/1.jpg", ENV)).toBe(false);
    expect(isOptimisableImage("https://images.unsplash.com/x", ENV)).toBe(false);
    expect(isOptimisableImage("/relative.jpg", ENV)).toBe(false);
  });
});

describe("publicImageUrl (W2-GATE-7)", () => {
  it("drops a pasted URL's query, fragment and user info", () => {
    expect(publicImageUrl("https://images.unsplash.com/photo-1?c=9876543210#mail=a@b.in")).toBe(
      "https://images.unsplash.com/photo-1",
    );
    expect(publicImageUrl("https://user:pw@images.unsplash.com/p.jpg")).toBe("https://images.unsplash.com/p.jpg");
    expect(publicImageUrl("/brand/og.png?x=1")).toBe("/brand/og.png");
  });

  it("keeps uploaded derivatives as they are and refuses other schemes", () => {
    expect(publicImageUrl("https://media.nivas.in/listings/b1/1600.jpg")).toBe("https://media.nivas.in/listings/b1/1600.jpg");
    for (const bad of ["javascript:alert(1)", "data:image/png;base64,AA", "//evil.example/x.jpg", "not a url", "", null]) {
      expect(publicImageUrl(bad)).toBeNull();
    }
  });

  it("is applied in JSON-LD and the image sitemap", () => {
    const pasted = "https://images.unsplash.com/photo-2?c=9876543210";
    const listing = {
      id: "926c77aa-7754-498b-aecb-9ae8eff2045c",
      ref: "b1r2k0a1",
      slug: "2-bhk-apartment-for-rent-in-koramangala-bengaluru",
      status: "ACTIVE",
      listingType: "RENT",
      propertyType: "APARTMENT",
      price: 30000,
      bedrooms: 2,
      city: { slug: "bengaluru", name: "Bengaluru", state: "Karnataka" },
      locality: null,
      amenities: [],
      images: [{ url: pasted, caption: null, width: 1600, height: 1200, position: 0 }],
      addressVisibility: "PRIVATE",
      latitude: null,
      longitude: null,
      reraId: null,
    } as unknown as Parameters<typeof listingGraph>[0];
    const json = JSON.stringify(graph(listingGraph(listing, "/properties/x-b1r2k0a1")));
    expect(json).toContain("https://images.unsplash.com/photo-2");
    expect(json).not.toContain("9876543210");
    const xml = urlsetXml([{ loc: "https://nivas.example/properties/x-b1r2k0a1", images: [pasted] }]);
    expect(xml).toContain("<image:loc>https://images.unsplash.com/photo-2</image:loc>");
    expect(xml).not.toContain("9876543210");
  });
});
