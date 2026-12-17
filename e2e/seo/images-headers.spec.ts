import { check, expect, test } from "../fixtures/test";
import { collect, requireSome } from "./lib/rules";

/**
 * Images in server HTML (UAT-121; tech-design §7.6) and the security headers
 * every response carries (tech-design §7.1; FE2-01).
 */

test(...check("seo.images.alt-dimensions", "UAT-121 every listing photo in server HTML has alt text and dimensions", async ({ crawler, manifest }) => {
  const pages = [...manifest.listings, ...manifest.cities.slice(0, 2), ...manifest.landings.slice(0, 2)];
  requireSome("page with photos", pages);
  const problems = await collect(pages, async (entry) => {
    const snap = await crawler.snapshot(entry.path);
    if (snap.status !== 200) return `${entry.path}: status ${snap.status}`;
    const photos = snap.images.filter((img) => !/\.svg(\?|$)|^data:/.test(img.src));
    if (entry.kind === "listing" && !photos.length) return `${entry.path}: no <img> in the server HTML`;
    const found: string[] = [];
    for (const img of photos) {
      const name = img.src.split("?")[0].split("/").slice(-2).join("/") || img.src.slice(0, 60);
      if (img.alt === null) found.push(`${entry.path}: <img ${name}> has no alt attribute`);
      else if (!img.alt.trim() && !img.decorativeOk) found.push(`${entry.path}: <img ${name}> has an empty alt outside a labelled control`);
      if (!img.fill && !(img.width && img.height)) found.push(`${entry.path}: <img ${name}> has no width/height (layout shift)`);
    }
    if (entry.kind === "listing") {
      const l = entry.listing!;
      const cover = photos.find((img) => img.alt && img.alt.trim());
      if (cover && l.locality && !cover.alt!.includes(l.locality.name) && !cover.alt!.includes(l.city.name)) {
        found.push(`${entry.path}: cover alt "${cover.alt}" does not describe the home (no locality or city)`);
      }
    }
    return found;
  });
  expect(problems).toEqual([]);
}));

const SECURITY_HEADERS: Array<[string, RegExp]> = [
  ["strict-transport-security", /max-age=\d{7,}/],
  ["x-content-type-options", /^nosniff$/i],
  ["referrer-policy", /^strict-origin-when-cross-origin$/i],
  ["permissions-policy", /camera=\(\)/],
  ["content-security-policy", /default-src 'self'/],
];

test(...check("seo.headers.security", "§7.1 security headers on every page type, no X-Powered-By", async ({ crawler, manifest }) => {
  const paths = ["/", manifest.cities[0]?.path, manifest.listings[0]?.path, "/search", "/login", "/no-such-page-e2e"].filter(Boolean) as string[];
  const problems = await collect(paths, async (path) => {
    const res = await crawler.get(path);
    const found: string[] = [];
    for (const [name, want] of SECURITY_HEADERS) {
      const value = res.headers[name];
      if (!value) found.push(`${path}: no ${name}`);
      else if (!want.test(value)) found.push(`${path}: ${name} "${value.slice(0, 80)}" does not match ${want}`);
    }
    const csp = res.headers["content-security-policy"] ?? "";
    const frameDeny = /^deny$/i.test(res.headers["x-frame-options"] ?? "") || /frame-ancestors 'none'/.test(csp);
    if (!frameDeny) found.push(`${path}: framing allowed (want X-Frame-Options DENY or frame-ancestors 'none')`);
    if (res.headers["x-powered-by"]) found.push(`${path}: X-Powered-By "${res.headers["x-powered-by"]}"`);
    return found;
  });
  expect(problems).toEqual([]);
}));
