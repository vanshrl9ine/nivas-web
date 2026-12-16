import type { Metadata } from "next";

import { absoluteUrl, canonicalPath, siteUrl } from "./urls";

/**
 * Metadata builders (tech-design §3). Every indexable page builds its
 * `generateMetadata` result here, so canonicals, hreflang, Open Graph and
 * robots are the same everywhere.
 *
 * Relative URLs resolve against the root layout's `metadataBase`
 * (NEXT_PUBLIC_SITE_URL, DEC-03), so canonicals come out absolute.
 */

export const SITE_NAME = "Nivas";

/** The default description: product copy, no technology names (UAT-103). */
export const SITE_DESCRIPTION =
  "Flats, houses and villas to rent or buy from owners and agents in Bengaluru, Mumbai, Pune, Hyderabad, Chennai, Delhi NCR and more.";

/** The default share image (1200×630), used wherever a page has no image of its own. */
export const DEFAULT_OG_IMAGE = {
  path: "/og/default.png",
  width: 1200,
  height: 630,
  alt: "Nivas: homes to rent and buy across India",
} as const;

function defaultImage(): { url: string; width: number; height: number; alt: string } {
  return {
    url: absoluteUrl(DEFAULT_OG_IMAGE.path),
    width: DEFAULT_OG_IMAGE.width,
    height: DEFAULT_OG_IMAGE.height,
    alt: DEFAULT_OG_IMAGE.alt,
  };
}

/**
 * The root layout's metadata (tech-design §3.1). `metadataBase` makes every
 * relative canonical, hreflang and image URL absolute on NEXT_PUBLIC_SITE_URL.
 *
 * There is deliberately no root canonical or hreflang: a page that doesn't
 * build its own (private and client-only pages) gets none, rather than
 * inheriting one that points at the home page.
 */
export const ROOT_METADATA: Metadata = {
  metadataBase: new URL(`${siteUrl()}/`),
  applicationName: SITE_NAME,
  title: { default: "Nivas: homes to rent and buy across India", template: `%s | ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  openGraph: { siteName: SITE_NAME, locale: "en_IN", type: "website", images: [defaultImage()] },
  twitter: { card: "summary_large_image", images: [{ url: defaultImage().url, alt: DEFAULT_OG_IMAGE.alt }] },
  robots: { index: true, follow: true },
  formatDetection: { telephone: false, email: false, address: false },
};

/** Robots presets (tech-design §3.3). */
export const ROBOTS_INDEX: NonNullable<Metadata["robots"]> = { index: true, follow: true };
/** Thin or filtered public pages: city with 0 listings, landing < 3, any non-`page` param. */
export const ROBOTS_NOINDEX_FOLLOW: NonNullable<Metadata["robots"]> = { index: false, follow: true };
/** Private routes: dashboards, auth, shortlist, saved searches, account, admin. */
export const ROBOTS_PRIVATE: NonNullable<Metadata["robots"]> = { index: false, follow: false };

export interface PageMetadataInput {
  /** Without the "| Nivas" suffix; the root template adds it (unless `absoluteTitle`). */
  title: string;
  /** The title is complete as given (the template adds nothing). */
  absoluteTitle?: boolean;
  /** ≤ 155 characters, generated from fields, never seller free text. */
  description: string;
  /** The page's path from route params only, e.g. "/rent/2-bhk-flats-in-bengaluru". */
  path: string;
  /** 1-based; 2 and later add "?page=N" to the canonical. */
  page?: number | null;
  /** Default: index, follow. */
  robots?: NonNullable<Metadata["robots"]>;
  /** Absolute or site-relative; default: the root layout's OG image. */
  image?: { url: string; width?: number; height?: number; alt: string } | null;
  /**
   * The route has its own `opengraph-image` (FE1-15): set no image here, so
   * `og:image` is the generated one and `twitter:image` is left out (X falls
   * back to `og:image`) instead of pointing at the default.
   */
  generatedImage?: boolean;
  /** Open Graph type. Default "website". */
  ogType?: "website" | "article";
}

/**
 * `alternates` for a canonical path: self-canonical plus hreflang en-IN and
 * x-default, all absolute on NEXT_PUBLIC_SITE_URL so they never depend on
 * `metadataBase` (or fall back to localhost).
 */
export function alternatesFor(path: string, page?: number | null): NonNullable<Metadata["alternates"]> {
  const canonical = absoluteUrl(canonicalPath(path, page));
  return { canonical, languages: { "en-IN": canonical, "x-default": canonical } };
}

/**
 * The full metadata of one public page. Next merges metadata per top-level key,
 * so `openGraph` and `twitter` here are complete (site name, locale, card and
 * an image, the default one when the page has none).
 */
export function pageMetadata(input: PageMetadataInput): Metadata {
  const alternates = alternatesFor(input.path, input.page);
  const canonical = alternates.canonical as string;
  const image = input.generatedImage
    ? null
    : input.image
      ? { ...input.image, url: input.image.url.startsWith("/") ? absoluteUrl(input.image.url) : input.image.url }
      : defaultImage();
  return {
    title: input.absoluteTitle ? { absolute: input.title } : input.title,
    description: input.description,
    alternates,
    robots: input.robots ?? ROBOTS_INDEX,
    openGraph: {
      title: input.title,
      description: input.description,
      url: canonical,
      type: input.ogType ?? "website",
      siteName: SITE_NAME,
      locale: "en_IN",
      ...(image ? { images: [image] } : {}),
    },
    twitter: {
      card: "summary_large_image",
      title: input.title,
      description: input.description,
      ...(image ? { images: [{ url: image.url, alt: image.alt }] } : {}),
    },
  };
}
