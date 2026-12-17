/**
 * Which image hosts `next/image` may optimise (tech-design §7.6). Import-free:
 * `next.config.ts` builds `images.remotePatterns` from the same list the pages
 * use to decide `unoptimized`, so a host outside `NIVAS_IMAGE_HOSTS` still
 * renders (as a plain image) instead of failing.
 *
 * `NIVAS_IMAGE_HOSTS` is a comma-separated list of hosts, each optionally with
 * a port and a scheme: `media.nivas.in`, `images.unsplash.com`,
 * `http://localhost:9110`. Without a scheme https is assumed.
 */

type Env = Readonly<Record<string, string | undefined>>;

export interface ImageHost {
  protocol: "https" | "http";
  hostname: string;
  port: string;
}

export function imageHosts(env: Env): ImageHost[] {
  return (env.NIVAS_IMAGE_HOSTS ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .flatMap((entry): ImageHost[] => {
      try {
        const url = new URL(entry.includes("://") ? entry : `https://${entry}`);
        if (url.protocol !== "https:" && url.protocol !== "http:") return [];
        return [{ protocol: url.protocol === "http:" ? "http" : "https", hostname: url.hostname, port: url.port }];
      } catch {
        return [];
      }
    });
}

/** `images.remotePatterns` for next.config.ts. */
export function remotePatternsFor(env: Env): { protocol: "https" | "http"; hostname: string; port: string; pathname: string }[] {
  return imageHosts(env).map((host) => ({ ...host, pathname: "/**" }));
}

/** True when `next/image` may optimise this URL; otherwise render it `unoptimized`. */
export function isOptimisableImage(src: string, env: Env): boolean {
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return false;
  }
  return imageHosts(env).some(
    (host) => `${host.protocol}:` === url.protocol && host.hostname === url.hostname && host.port === url.port,
  );
}

/**
 * The image hosts as built into this bundle. `next.config.ts` inlines
 * `NIVAS_IMAGE_HOSTS`, so a component rendered on the server and hydrated in
 * the browser decides `unoptimized` the same way in both places. `next start`
 * evaluates next.config.ts again for `images.remotePatterns`, so the variable
 * must hold the same value at build and at run time (.env.example).
 */
export function bundledImageEnv(): Env {
  return { NIVAS_IMAGE_HOSTS: process.env.NIVAS_IMAGE_HOSTS };
}

/**
 * A listing photo URL as it may appear in a page, its props, metadata, JSON-LD
 * or a sitemap (wave-2 gate W2-GATE-7), or null when it isn't an http(s) or
 * site-relative URL. Sellers can paste photo URLs from allowed hosts, and the
 * query, fragment and any user info are theirs to write ("?c=9876543210"), so
 * they are removed. Uploaded photos are served from fixed derivative paths
 * with no query (DEC-50), so they are unchanged; a pasted image loads without
 * its query (next/image resizes it anyway).
 */
export function publicImageUrl(src: string | null | undefined): string | null {
  if (!src) return null;
  if (src.startsWith("/") && !src.startsWith("//")) return src.split(/[?#]/)[0];
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  url.search = "";
  url.hash = "";
  url.username = "";
  url.password = "";
  return url.href;
}
