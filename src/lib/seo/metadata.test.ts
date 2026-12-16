import { describe, expect, it } from "vitest";

import { alternatesFor, pageMetadata, ROBOTS_NOINDEX_FOLLOW, ROOT_METADATA } from "./metadata";

describe("pageMetadata", () => {
  it("is self-canonical with hreflang en-IN and x-default", () => {
    expect(alternatesFor("/Rent/Flats-In-Bengaluru/", 2)).toEqual({
      canonical: "/rent/flats-in-bengaluru?page=2",
      languages: {
        "en-IN": "/rent/flats-in-bengaluru?page=2",
        "x-default": "/rent/flats-in-bengaluru?page=2",
      },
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
      url: "/rent/2-bhk-flats-in-bengaluru",
      locale: "en_IN",
    });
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
