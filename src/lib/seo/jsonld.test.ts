import { afterEach, describe, expect, it, vi } from "vitest";

import { breadcrumbs, faqPage, graph, itemList, organization, serializeJsonLd, webSite } from "./jsonld";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("JSON-LD builders", () => {
  it("gives every breadcrumb but the last an absolute URL", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://www.nivas.in");
    const node = breadcrumbs([
      { name: "Home", path: "/" },
      { name: "Bengaluru", path: "/city/bengaluru" },
      { name: "Koramangala", path: "/city/bengaluru/koramangala" },
    ]);
    expect(node.itemListElement).toEqual([
      { "@type": "ListItem", position: 1, name: "Home", item: "https://www.nivas.in/" },
      { "@type": "ListItem", position: 2, name: "Bengaluru", item: "https://www.nivas.in/city/bengaluru" },
      { "@type": "ListItem", position: 3, name: "Koramangala" },
    ]);
  });

  it("lists URLs only in an ItemList", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://www.nivas.in");
    const node = itemList(["/properties/a-k7m2x9qa"]);
    expect(node.numberOfItems).toBe(1);
    expect(node.itemListElement).toEqual([
      { "@type": "ListItem", position: 1, url: "https://www.nivas.in/properties/a-k7m2x9qa" },
    ]);
  });

  it("builds FAQPage from visible questions and answers", () => {
    const node = faqPage([{ question: "What is the median rent?", answer: "₹52,000 as of 16 Dec 2026." }]);
    expect(node["@type"]).toBe("FAQPage");
    expect(node.mainEntity).toEqual([
      {
        "@type": "Question",
        name: "What is the median rent?",
        acceptedAnswer: { "@type": "Answer", text: "₹52,000 as of 16 Dec 2026." },
      },
    ]);
  });

  it("omits sameAs without social URLs and keeps only https ones", () => {
    vi.stubEnv("NIVAS_SOCIAL_URLS", "");
    expect(organization()).not.toHaveProperty("sameAs");
    vi.stubEnv("NIVAS_SOCIAL_URLS", "https://x.com/nivas, javascript:alert(1)");
    expect(organization().sameAs).toEqual(["https://x.com/nivas"]);
  });

  it("joins nodes into one graph and skips nulls", () => {
    const data = graph(organization(), [webSite()], null);
    expect(data["@context"]).toBe("https://schema.org");
    expect(data["@graph"].map((node) => node["@type"])).toEqual(["Organization", "WebSite"]);
  });
});

describe("serializeJsonLd", () => {
  it("keeps a closing script tag in a value inert", () => {
    const out = serializeJsonLd(faqPage([{ question: "</script><script>alert(1)</script>", answer: "x" }]));
    expect(out).not.toContain("<");
    expect(JSON.parse(out).mainEntity[0].name).toBe("</script><script>alert(1)</script>");
  });

  it("escapes the JavaScript line separators", () => {
    const out = serializeJsonLd({ name: "a\u2028b\u2029c" });
    expect(out).toContain("\\u2028");
    expect(out).toContain("\\u2029");
    expect(JSON.parse(out).name).toBe("a\u2028b\u2029c");
  });
});
