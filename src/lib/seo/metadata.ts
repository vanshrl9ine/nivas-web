import type { Metadata } from "next";

import { canonicalPath, siteUrl } from "./urls";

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
  openGraph: { siteName: SITE_NAME, locale: "en_IN", type: "website" },
  twitter: { card: "summary_large_image" },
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
  /** Without the "| Nivas" suffix; the root template adds it. */
  title: string;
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
  /** Open Graph type. Default "website". */
  ogType?: "website" | "article";
}

/** `alternates` for a canonical path: self-canonical plus hreflang en-IN and x-default. */
export function alternatesFor(path: string, page?: number | null): NonNullable<Metadata["alternates"]> {
  const canonical = canonicalPath(path, page);
  return { canonical, languages: { "en-IN": canonical, "x-default": canonical } };
}

/** The full metadata of one public page. */
export function pageMetadata(input: PageMetadataInput): Metadata {
  const alternates = alternatesFor(input.path, input.page);
  const canonical = alternates.canonical as string;
  const images = input.image ? [input.image] : undefined;
  return {
    title: input.title,
    description: input.description,
    alternates,
    robots: input.robots ?? ROBOTS_INDEX,
    openGraph: {
      title: input.title,
      description: input.description,
      url: canonical,
      type: input.ogType ?? "website",
      siteName: "Nivas",
      locale: "en_IN",
      ...(images ? { images } : {}),
    },
    twitter: {
      card: "summary_large_image",
      title: input.title,
      description: input.description,
      ...(images ? { images: images.map((image) => image.url) } : {}),
    },
  };
}
