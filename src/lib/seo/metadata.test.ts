import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { alternatesFor, pageMetadata, ROBOTS_NOINDEX_FOLLOW, ROOT_METADATA } from "./metadata";

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://www.nivas.in"));
afterEach(() => vi.unstubAllEnvs());

describe("pageMetadata", () => {
  it("is self-canonical with absolute hreflang en-IN and x-default", () => {
    expect(alternatesFor("/Rent/Flats-In-Bengaluru/", 2)).toEqual({
      canonical: "https://www.nivas.in/rent/flats-in-bengaluru?page=2",
      languages: {
        "en-IN": "https://www.nivas.in/rent/flats-in-bengaluru?page=2",
        "x-default": "https://www.nivas.in/rent/flats-in-bengaluru?page=2",
      },
    });
  });

  it("uses the default share image when the page has none, with alt text on both cards", () => {
    const meta = pageMetadata({ title: "t", description: "d", path: "/city/pune" });
    const image = {
      url: "https://www.nivas.in/og/default.png",
      width: 1200,
      height: 630,
      alt: "Nivas: homes to rent and buy across India",
    };
    expect(meta.openGraph).toMatchObject({ images: [image], siteName: "Nivas", url: "https://www.nivas.in/city/pune" });
    expect(meta.twitter).toMatchObject({ images: [{ url: image.url, alt: image.alt }] });
  });

  it("makes a site-relative page image absolute", () => {
    const meta = pageMetadata({
      title: "t",
      description: "d",
      path: "/x",
      image: { url: "/properties/a-k7m2x9qa/opengraph-image", alt: "a" },
    });
    expect(meta.openGraph).toMatchObject({
      images: [{ url: "https://www.nivas.in/properties/a-k7m2x9qa/opengraph-image", alt: "a" }],
    });
  });

  it("fills Open Graph and Twitter from the same title and description", () => {
    const meta = pageMetadata({
      title: "2 BHK Flats for Rent in Bengaluru",
      description: "14 2 BHK flats for rent in Bengaluru from ₹42,000/month.",
      path: "/rent/2-bhk-flats-in-bengaluru",
      robots: ROBOTS_NOINDEX_FOLLOW,
    });
    expect(meta.robots).toEqual({ index: false, follow: true });
    expect(meta.openGraph).toMatchObject({
      title: "2 BHK Flats for Rent in Bengaluru",
      url: "https://www.nivas.in/rent/2-bhk-flats-in-bengaluru",
      locale: "en_IN",
    });
    expect(meta.twitter).toMatchObject({ card: "summary_large_image" });
  });

  it("leaves the image to the route's opengraph-image when it has one (FE1-15)", () => {
    const meta = pageMetadata({ title: "Homes in Pune", description: "d", path: "/city/pune", generatedImage: true });
    expect(meta.openGraph).not.toHaveProperty("images");
    expect(meta.twitter).not.toHaveProperty("images");
    expect(meta.twitter).toMatchObject({ card: "summary_large_image" });
  });

  it("indexes by default", () => {
    const meta = pageMetadata({ title: "t", description: "d", path: "/" });
    expect(meta.robots).toEqual({ index: true, follow: true });
  });
});

describe("ROOT_METADATA", () => {
  it("has product copy, no technology names, and no inherited canonical", () => {
    const text = JSON.stringify(ROOT_METADATA);
    expect(text).not.toMatch(/elasticsearch|postgres/i);
    expect(ROOT_METADATA.description).toMatch(/rent or buy/);
    expect(ROOT_METADATA.alternates).toBeUndefined();
    expect(ROOT_METADATA.metadataBase?.toString()).toMatch(/^https?:\/\/[^/]+\/$/);
    expect(ROOT_METADATA.title).toMatchObject({ template: "%s | Nivas" });
    expect(ROOT_METADATA.openGraph).toMatchObject({ locale: "en_IN", siteName: "Nivas" });
  });
});
