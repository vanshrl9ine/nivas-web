import type { APIRequestContext, Browser, BrowserContext, Page } from "@playwright/test";

import { BASE_URL, BLOCKED_HOSTS } from "../../env";

/**
 * What a crawler receives: the raw response of one GET (redirects not
 * followed, test-strategy principle 2) and the DOM of that exact HTML parsed by
 * Chromium with JavaScript off. Both are cached per worker, so the many checks
 * over one URL fetch it once.
 */

export interface RawResponse {
  path: string;
  url: string;
  status: number;
  headers: Record<string, string>;
  /** Location header, made absolute against the site. */
  location: string | null;
  body: string;
  contentType: string;
}

export interface Anchor {
  href: string;
  text: string;
  rel: string;
  /** Inside a card marked as promoted (data-promoted-slot / data-promoted, or a "Promoted" chip). */
  promoted: boolean;
  /** Inside the site footer. */
  inFooter: boolean;
}

export interface ImageTag {
  src: string;
  alt: string | null;
  width: string | null;
  height: string | null;
  fill: boolean;
  /** Inside a button or link that has its own accessible name (thumbnails may use alt=""). */
  decorativeOk: boolean;
}

export interface Snapshot extends RawResponse {
  lang: string;
  titles: string[];
  title: string;
  descriptions: string[];
  description: string;
  /** Every robots meta (name=robots and name=googlebot), lower case. */
  robotsMeta: string[];
  canonicals: string[];
  alternates: Array<{ hreflang: string; href: string }>;
  /** og:* and twitter:* (property or name), every value. */
  social: Record<string, string[]>;
  h1s: string[];
  jsonLd: Array<{ raw: string; value?: unknown; error?: string }>;
  anchors: Anchor[];
  images: ImageTag[];
  /** Visible-ish text of the body as the server sent it (scripts and styles removed). */
  text: string;
  /** Search inputs or forms posting to /search. */
  searchForms: number;
  /** Breadcrumb trail as visible names, if a nav labelled breadcrumb exists. */
  breadcrumbTrail: string[];
  /** Text of each <details>/<summary> FAQ or [itemtype*=Question] block: {question, answer}. */
  faq: Array<{ question: string; answer: string }>;
}

function absolute(location: string | null): string | null {
  if (!location) return null;
  try {
    return new URL(location, `${BASE_URL}/`).toString();
  } catch {
    return location;
  }
}

/** The path (and query) of a URL on any origin. */
export function pathOf(url: string): string {
  const u = new URL(url, `${BASE_URL}/`);
  return `${u.pathname}${u.search}`;
}

export class Crawler {
  private readonly raw = new Map<string, Promise<RawResponse>>();
  private readonly snaps = new Map<string, Promise<Snapshot>>();
  private context: BrowserContext | null = null;
  private parser: Page | null = null;
  /** One parse at a time: the parser page is shared. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly request: APIRequestContext,
    private readonly browser: Browser,
  ) {}

  /** One GET, redirects not followed. `headers` bypass the cache. */
  get(path: string, headers?: Record<string, string>): Promise<RawResponse> {
    const key = headers ? `${path}#${JSON.stringify(headers)}` : path;
    let hit = this.raw.get(key);
    if (!hit) {
      hit = this.fetch(path, headers);
      this.raw.set(key, hit);
    }
    return hit;
  }

  private async fetch(path: string, headers?: Record<string, string>): Promise<RawResponse> {
    const url = /^https?:/.test(path) ? path : `${BASE_URL}${path}`;
    const res = await this.request.get(url, { maxRedirects: 0, failOnStatusCode: false, headers, timeout: 20_000 });
    const all = res.headers();
    const contentType = all["content-type"] ?? "";
    const binary = /^(image|application\/(pdf|octet-stream))/.test(contentType);
    return {
      path,
      url,
      status: res.status(),
      headers: all,
      location: absolute(all.location ?? null),
      body: binary ? "" : await res.text(),
      contentType,
    };
  }

  /** The raw bytes of a URL (images). */
  async bytes(url: string, headers?: Record<string, string>): Promise<{ status: number; headers: Record<string, string>; body: Buffer }> {
    const res = await this.request.get(url, { maxRedirects: 0, failOnStatusCode: false, headers, timeout: 20_000 });
    return { status: res.status(), headers: res.headers(), body: await res.body() };
  }

  /** The raw response plus its parsed DOM. */
  snapshot(path: string): Promise<Snapshot> {
    let hit = this.snaps.get(path);
    if (!hit) {
      hit = this.get(path).then((raw) => {
        const next = this.queue.then(() => this.parse(raw));
        this.queue = next.catch(() => undefined);
        return next;
      });
      this.snaps.set(path, hit);
    }
    return hit;
  }

  private async page(): Promise<Page> {
    if (!this.parser) {
      this.context = await this.browser.newContext({ javaScriptEnabled: false });
      await this.context.route("**/*", (route) => route.abort());
      this.parser = await this.context.newPage();
    }
    return this.parser;
  }

  private async parse(raw: RawResponse): Promise<Snapshot> {
    const page = await this.page();
    // Sub-resources are aborted by the route above: only the HTML is parsed.
    await page.setContent(raw.contentType.includes("html") ? raw.body : "<html></html>", { waitUntil: "commit" });
    const dom = await page.evaluate(() => {
      const all = (sel: string) => Array.from(document.querySelectorAll(sel));
      const attr = (el: Element, name: string) => el.getAttribute(name);
      const text = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
      const metas = (name: string) =>
        all(`meta[name="${name}" i]`).map((m) => attr(m, "content") ?? "");
      const social: Record<string, string[]> = {};
      for (const m of all("meta[property], meta[name]")) {
        const key = (attr(m, "property") ?? attr(m, "name") ?? "").toLowerCase();
        if (key.startsWith("og:") || key.startsWith("twitter:")) {
          (social[key] ??= []).push(attr(m, "content") ?? "");
        }
      }
      // Promoted (PL-4): a marked slot (`data-promoted-slot` since FE2-05/06, older `data-promoted`…), the
      // "Promoted homes" section, or a card carrying the chip (`data-promoted-chip`) or a leaf "Promoted".
      const MARKS = "[data-promoted], [data-promoted-slot], [data-promotion], [data-placement-id], section[aria-label='Promoted homes']";
      const isPromoted = (el: Element) => {
        if (el.closest(MARKS)) return true;
        const card = el.closest("article, li, [data-card], [data-slot='card']");
        if (!card) return false;
        if (card.querySelector("[data-promoted-chip]")) return true;
        return Array.from(card.querySelectorAll("*")).some(
          (child) => child.children.length === 0 && /^\s*promoted\s*$/i.test(child.textContent ?? ""),
        );
      };
      const body = document.body?.cloneNode(true) as HTMLElement | undefined;
      body?.querySelectorAll("script, style, noscript, template").forEach((n) => n.remove());
      const crumbNav = document.querySelector(
        'nav[aria-label*="breadcrumb" i], [data-breadcrumbs], ol[aria-label*="breadcrumb" i]',
      );
      const faq: Array<{ question: string; answer: string }> = [];
      for (const d of all("[data-faq] details, details[data-faq-item], section[aria-labelledby*='faq' i] details, #faq details")) {
        const summary = d.querySelector("summary");
        const question = text(summary);
        const clone = d.cloneNode(true) as HTMLElement;
        clone.querySelector("summary")?.remove();
        faq.push({ question, answer: text(clone) });
      }
      return {
        lang: document.documentElement.getAttribute("lang") ?? "",
        titles: all("head title").map((t) => text(t)),
        descriptions: metas("description"),
        robotsMeta: [...metas("robots"), ...metas("googlebot")].map((v) => v.toLowerCase()),
        canonicals: all('link[rel="canonical" i]').map((l) => attr(l, "href") ?? ""),
        alternates: all('link[rel="alternate" i][hreflang]').map((l) => ({
          hreflang: attr(l, "hreflang") ?? "",
          href: attr(l, "href") ?? "",
        })),
        social,
        h1s: all("h1").map((h) => text(h)),
        jsonLd: all('script[type="application/ld+json" i]').map((s) => s.textContent ?? ""),
        anchors: all("a[href]").map((a) => ({
          href: attr(a, "href") ?? "",
          text: text(a),
          rel: (attr(a, "rel") ?? "").toLowerCase(),
          promoted: isPromoted(a),
          inFooter: Boolean(a.closest("footer")),
        })),
        images: all("img").map((img) => ({
          src: attr(img, "src") ?? "",
          alt: attr(img, "alt"),
          width: attr(img, "width"),
          height: attr(img, "height"),
          fill: attr(img, "data-nimg") === "fill",
          decorativeOk: Boolean(
            img.closest("button[aria-label], a[aria-label], button[title], [aria-hidden='true']") ||
              (img.closest("button, a") && text(img.closest("button, a"))),
          ),
        })),
        text: (body?.textContent ?? "").replace(/\s+/g, " ").trim(),
        searchForms: all('input[type="search"], form[action*="/search"], form[role="search"], [role="search"]').length,
        breadcrumbTrail: crumbNav ? Array.from(crumbNav.querySelectorAll("li")).map((li) => text(li)) : [],
        faq,
      };
    });
    return {
      ...raw,
      ...dom,
      title: dom.titles[0] ?? "",
      description: dom.descriptions[0] ?? "",
      jsonLd: dom.jsonLd.map((rawText) => {
        try {
          return { raw: rawText, value: JSON.parse(rawText) as unknown };
        } catch (error) {
          return { raw: rawText, error: (error as Error).message };
        }
      }),
    };
  }

  /** Parses an XML body with the browser's XML parser: root element, namespace, and <loc>/<lastmod> pairs. */
  async xml(body: string): Promise<XmlDoc> {
    const page = await this.page();
    const run = this.queue.then(() =>
      page.evaluate((text) => {
        const doc = new DOMParser().parseFromString(text, "application/xml");
        const error = doc.getElementsByTagName("parsererror")[0];
        const root = doc.documentElement;
        const entries = Array.from(root?.children ?? []).map((el) => {
          const child = (name: string) => Array.from(el.children).find((c) => c.localName === name)?.textContent?.trim() ?? null;
          return {
            loc: child("loc") ?? "",
            lastmod: child("lastmod"),
            images: Array.from(el.getElementsByTagNameNS("*", "image")).length,
          };
        });
        return {
          error: error ? (error.textContent ?? "parse error").slice(0, 200) : null,
          root: root?.localName ?? "",
          namespace: root?.namespaceURI ?? "",
          entries,
        };
      }, body),
    );
    this.queue = run.catch(() => undefined);
    return run;
  }

  async close(): Promise<void> {
    await this.context?.close();
  }
}

export interface XmlDoc {
  error: string | null;
  root: string;
  namespace: string;
  entries: Array<{ loc: string; lastmod: string | null; images: number }>;
}

/** A fresh browser context with JavaScript off, for "what a crawler sees" renders. */
export async function noJsContext(browser: Browser): Promise<BrowserContext> {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL: BASE_URL });
  for (const host of BLOCKED_HOSTS) await context.route(`https://${host}/**`, (r) => r.abort());
  return context;
}
