import { describe, expect, it } from "vitest";

import {
  escapeXml,
  laterOf,
  lastmodOf,
  MAX_URLS_PER_SITEMAP,
  parseSitemapFile,
  sitemapFileName,
  sitemapIndexXml,
  urlsetXml,
} from "./sitemap-xml";

describe("sitemap files", () => {
  it("parses the known children and nothing else", () => {
    expect(parseSitemapFile("static.xml")).toEqual({ kind: "static" });
    expect(parseSitemapFile("landings.xml")).toEqual({ kind: "landings" });
    expect(parseSitemapFile("listings-0.xml")).toEqual({ kind: "listings", shard: 0 });
    expect(parseSitemapFile("listings-12.xml")).toEqual({ kind: "listings", shard: 12 });
    for (const bad of ["listings-01.xml", "listings-.xml", "listings-1.xml.gz", "og.xml", "Static.xml", "../x.xml", "listings-1234567.xml"]) {
      expect(parseSitemapFile(bad)).toBeNull();
    }
    expect(sitemapFileName({ kind: "listings", shard: 3 })).toBe("listings-3.xml");
  });
});

describe("xml writer", () => {
  it("escapes the five XML characters", () => {
    expect(escapeXml(`a&b<c>d"e'f`)).toBe("a&amp;b&lt;c&gt;d&quot;e&apos;f");
  });

  it("writes lastmod only when it is a real date", () => {
    expect(lastmodOf("2026-12-01T10:00:00Z")).toBe("2026-12-01T10:00:00.000Z");
    expect(lastmodOf("")).toBeNull();
    expect(lastmodOf("yesterday")).toBeNull();
    expect(laterOf("2026-01-01T00:00:00Z", "2026-02-01T00:00:00Z")).toBe("2026-02-01T00:00:00.000Z");
    expect(laterOf(null, "nope")).toBeNull();
  });

  it("builds a urlset with at most five absolute images per URL", () => {
    const xml = urlsetXml([
      {
        loc: "https://www.nivas.in/rent/flats-in-pune?x=1&y=2",
        lastmod: "2026-12-01T10:00:00Z",
        images: ["https://m/1.jpg", "https://m/2.jpg", "https://m/3.jpg", "https://m/4.jpg", "https://m/5.jpg", "https://m/6.jpg", "/rel.jpg"],
      },
      { loc: "https://www.nivas.in/city/pune" },
    ]);
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain('xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"');
    expect(xml).toContain("<loc>https://www.nivas.in/rent/flats-in-pune?x=1&amp;y=2</loc>");
    expect(xml.match(/<image:image>/g)).toHaveLength(5);
    expect(xml).not.toContain("rel.jpg");
    expect(xml).toContain("<url><loc>https://www.nivas.in/city/pune</loc></url>");
  });

  it("caps a urlset at the per-file limit", () => {
    const urls = Array.from({ length: MAX_URLS_PER_SITEMAP + 3 }, (_, i) => ({ loc: `https://x/${i}` }));
    expect(urlsetXml(urls).match(/<url>/g)).toHaveLength(MAX_URLS_PER_SITEMAP);
  });

  it("builds a sitemapindex", () => {
    const xml = sitemapIndexXml([{ loc: "https://www.nivas.in/sitemaps/static.xml" }, { loc: "https://www.nivas.in/sitemaps/cities.xml", lastmod: "2026-12-01T00:00:00Z" }]);
    expect(xml).toContain('<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml).toContain("<sitemap><loc>https://www.nivas.in/sitemaps/cities.xml</loc><lastmod>2026-12-01T00:00:00.000Z</lastmod></sitemap>");
  });
});
