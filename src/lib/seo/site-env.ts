/**
 * Environment rules the build and the robots switch share. Import-free on
 * purpose: `next.config.ts` imports it by relative path, compiled on its own.
 */

type Env = Readonly<Record<string, string | undefined>>;

/** Only `NIVAS_ENV=production` (any case) is production; unset is not. */
export function isProductionEnv(env: Env): boolean {
  return (env.NIVAS_ENV ?? "").trim().toLowerCase() === "production";
}

/** `X-Robots-Tag` sent on every response outside production (tech-design §3.1). */
export const NON_PRODUCTION_ROBOTS_HEADER = { key: "X-Robots-Tag", value: "noindex, nofollow" } as const;

/**
 * Refuses a production build (`next build`) without a usable
 * `NEXT_PUBLIC_SITE_URL`: canonicals, sitemaps and JSON-LD are inlined from it at
 * build time, and a silent fallback would point every canonical at the wrong
 * host (DEC-03). `next dev` and `next start` are not checked.
 */
export function assertSiteUrlForBuild(env: Env, isProductionBuild: boolean): void {
  if (!isProductionBuild) return;
  const raw = (env.NEXT_PUBLIC_SITE_URL ?? "").trim();
  if (!raw) {
    throw new Error(
      "NEXT_PUBLIC_SITE_URL is not set. A production build needs the canonical site origin, " +
        "for example NEXT_PUBLIC_SITE_URL=https://www.<domain> (use https://nivas.example for local and CI builds, DEC-03).",
    );
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`NEXT_PUBLIC_SITE_URL must be an absolute URL such as https://www.<domain>; got "${raw}".`);
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error(`NEXT_PUBLIC_SITE_URL must use https (or http for local builds); got "${raw}".`);
  }
  if (url.pathname.replace(/\/+$/, "") !== "" || url.search || url.hash) {
    throw new Error(`NEXT_PUBLIC_SITE_URL must be an origin without a path or query; got "${raw}".`);
  }
  if (isProductionEnv(env) && url.protocol !== "https:") {
    throw new Error(`NEXT_PUBLIC_SITE_URL must use https when NIVAS_ENV=production; got "${raw}".`);
  }
}

/**
 * True while `next build` prerenders static routes. Pages with no params (`/`)
 * are rendered then; they skip API reads at build so a build never needs (or
 * reads from) a running API, and fill in on their first revalidation.
 */
export function isBuildPhase(env: Readonly<Record<string, string | undefined>> = process.env): boolean {
  return env.NEXT_PHASE === "phase-production-build";
}
