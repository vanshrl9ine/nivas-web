import type { Api, MockFixtures } from "../../fixtures/api";

/**
 * The URL manifest of the SEO suite (test-strategy §2.5), built at run time
 * from the API the website renders: every launch city, localities and facet
 * landings either side of the indexing threshold, live listings of each kind,
 * removed and never-published listings, unknown places, the static pages and
 * the private routes.
 *
 * Against the mock API the special cases come from `GET /__fixtures`. Against a
 * real gateway they come from the API plus these variables: `E2E_GONE_REFS`
 * (comma list of closed refs), `E2E_NOT_FOUND_REFS` (draft or pending refs),
 * `E2E_CITY_ALIAS` (`bangalore=bengaluru`), `E2E_RENAMED_LOCALITY`
 * (`bengaluru/old-slug=koramangala`). Expectations (index or not, totals) are
 * computed from the API with the thresholds of DEC-09: city ≥ 1, locality and
 * landing ≥ NIVAS_SEO_MIN_LISTINGS (3).
 */

export const MIN_LISTINGS = Number(process.env.E2E_SEO_MIN_LISTINGS || 3);

export type ListingType = "RENT" | "SALE";

/** Facet groups (backlog §3.19) and the property types they cover (tech-design §2.1, as amended). */
export const GROUP_TYPES: Record<string, string[]> = {
  flats: ["APARTMENT", "PENTHOUSE", "STUDIO"],
  "independent-houses": ["INDEPENDENT_HOUSE"],
  villas: ["VILLA"],
  "studio-apartments": ["STUDIO"],
  plots: ["PLOT"],
  "office-spaces": ["OFFICE"],
  shops: ["SHOP"],
  properties: ["APARTMENT", "PENTHOUSE", "STUDIO", "INDEPENDENT_HOUSE", "VILLA", "PLOT"],
};
export const COMMERCIAL_TYPES = ["OFFICE", "SHOP"];

export interface City {
  slug: string;
  name: string;
  state?: string;
  total: number;
}

export interface Locality {
  slug: string;
  urlSlug: string;
  name: string;
  citySlug: string;
  count: number;
}

export interface LandingCriteria {
  listingType: ListingType;
  group: string;
  bedrooms?: number;
  citySlug: string;
  cityName: string;
  locality?: Locality;
  byOwner?: boolean;
}

/** The public SEO detail (§3.2), the fields the checks read. */
export interface SeoDetail {
  id: string;
  ref: string;
  slug: string;
  status: string;
  listingType: ListingType;
  propertyType: string;
  title: string;
  description: string;
  price: number;
  bedrooms: number | null;
  carpetAreaSqft: number | null;
  city: { slug: string; name: string; state?: string };
  locality: { slug: string; urlSlug: string; name: string } | null;
  addressVisibility: "PUBLIC" | "PRIVATE";
  addressLine: string | null;
  pincode: string | null;
  latitude: number | null;
  longitude: number | null;
  images: Array<{ url: string; width?: number; height?: number; og?: string }>;
  seller: { displayName: string; type: "OWNER" | "AGENT"; agencyName?: string | null; reraNumber?: string | null };
  publishedAt: string;
  updatedAt: string;
}

export type Kind =
  | "home"
  | "city"
  | "city-empty"
  | "locality"
  | "locality-thin"
  | "landing"
  | "landing-thin"
  | "listing"
  | "listing-commercial"
  | "static";

export interface PageEntry {
  kind: Kind;
  path: string;
  /** Expected robots: index (self-canonical, in the sitemap) or `noindex, follow`. */
  index: boolean;
  /** Organic total behind a list page. */
  total?: number;
  city?: City;
  locality?: Locality;
  criteria?: LandingCriteria;
  listing?: SeoDetail;
}

export interface GoneEntry {
  path: string;
  ref: string;
  id: string;
  status: string;
  citySlug: string;
}

export interface Manifest {
  isMock: boolean;
  home: PageEntry;
  cities: PageEntry[];
  emptyCities: PageEntry[];
  localities: PageEntry[];
  thinLocalities: PageEntry[];
  landings: PageEntry[];
  thinLandings: PageEntry[];
  byOwnerLandings: PageEntry[];
  commercialLandings: PageEntry[];
  listings: PageEntry[];
  commercialListings: PageEntry[];
  staticPages: PageEntry[];
  /** `noindex, nofollow` and disallowed (§3.9). */
  privatePaths: string[];
  gone: GoneEntry[];
  /** Never published, pending review, unknown or malformed: 404. */
  notFoundPaths: string[];
  unknownCityPaths: string[];
  /** Old place URLs and their current paths (308/301). */
  placeMoves: Array<{ from: string; to: string }>;
  /** Old landing URLs (city alias, renamed locality, both, with case, slash and ?page=1 fixes) and their current paths: one 308/301 (DEC-114 d). */
  landingMoves: Array<{ from: string; to: string }>;
  /** A live listing with a slug that predates its last edit: any slug + ref → 301 to the canonical. */
  liveForRedirects: SeoDetail[];
  /** Every page expected to be indexable. */
  indexable: PageEntry[];
  /** Every public 200 page (indexable or noindex, follow). */
  publicPages: PageEntry[];
}

/** Static indexable pages (§3.9) and the ticket that ships each. */
export const STATIC_PATHS = [
  "/privacy",
  "/terms",
  "/listing-policy",
  "/refunds",
  "/cookies",
  "/grievance",
  "/contact",
  "/about",
  "/safety",
  "/post-property",
];

export const PRIVATE_PATHS = [
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/dashboard",
  "/dashboard/listings/new",
  "/shortlist",
  "/saved-searches",
  "/notifications",
  "/enquiries",
  "/account",
  "/admin",
  "/alerts/unsubscribe",
  "/compare",
];

/** The criteria as organic `GET /search` parameters (page 1, default sort). */
export function searchParams(c: LandingCriteria, size = 20): Record<string, string> {
  const params: Record<string, string> = {
    city: c.citySlug,
    listingType: c.listingType,
    propertyTypes: GROUP_TYPES[c.group].join(","),
    size: String(size),
  };
  if (c.bedrooms) params.bedrooms = String(c.bedrooms);
  if (c.locality) params.localitySlugs = c.locality.slug;
  if (c.byOwner) params.sellerType = "OWNER";
  return params;
}

export function landingPath(c: LandingCriteria): string {
  const parts: string[] = [];
  if (c.bedrooms) parts.push(`${c.bedrooms}-bhk`);
  parts.push(c.group, "in");
  if (c.locality) parts.push(c.locality.urlSlug);
  parts.push(c.citySlug);
  if (c.byOwner) parts.push("by-owner");
  return `/${c.listingType === "RENT" ? "rent" : "buy"}/${parts.join("-")}`;
}

export function listingPathOf(l: { slug: string; ref: string }): string {
  return `/properties/${l.slug}-${l.ref}`;
}

interface SearchPage {
  results: { content: Array<Record<string, unknown> & { ref: string; slug: string; id: string }>; totalElements: number };
  facets?: { localities?: Array<{ key: string; urlSlug: string; label: string; count: number }> };
}

export async function organicSearch(api: Api, params: Record<string, string>): Promise<SearchPage> {
  return api.get<SearchPage>("/search", { params });
}

function envList(name: string): string[] {
  return (process.env[name] ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export async function buildManifest(api: Api): Promise<Manifest> {
  const isMock = await api.isMock();
  const fixtures = isMock ? await api.get<MockFixtures>("/__fixtures") : null;

  // -- cities ---------------------------------------------------------------
  const registry = await api.get<Array<{ slug: string; name: string; state?: string }>>("/places/cities");
  const cities: City[] = [];
  for (const c of registry) {
    const page = await organicSearch(api, { city: c.slug, size: "0" });
    cities.push({ slug: c.slug, name: c.name, state: c.state, total: page.results.totalElements });
  }
  const withListings = cities.filter((c) => c.total > 0).sort((a, b) => b.total - a.total);

  const cityEntries: PageEntry[] = withListings.map((city) => ({ kind: "city", path: `/city/${city.slug}`, index: true, total: city.total, city }));
  const emptyCities: PageEntry[] = cities
    .filter((c) => c.total === 0)
    .map((city) => ({ kind: "city-empty", path: `/city/${city.slug}`, index: false, total: 0, city }));

  // -- localities -----------------------------------------------------------
  const localities: PageEntry[] = [];
  const thinLocalities: PageEntry[] = [];
  for (const city of withListings) {
    const page = await organicSearch(api, { city: city.slug, size: "0" });
    const facets = (page.facets?.localities ?? []).map<Locality>((f) => ({
      slug: f.key,
      urlSlug: f.urlSlug,
      name: f.label,
      citySlug: city.slug,
      count: f.count,
    }));
    for (const locality of facets.filter((f) => f.count >= MIN_LISTINGS).slice(0, 2)) {
      localities.push({ kind: "locality", path: `/city/${city.slug}/${locality.urlSlug}`, index: true, total: locality.count, city, locality });
    }
    const thin = facets.find((f) => f.count > 0 && f.count < MIN_LISTINGS);
    if (thin && thinLocalities.length < 2) {
      thinLocalities.push({ kind: "locality-thin", path: `/city/${city.slug}/${thin.urlSlug}`, index: false, total: thin.count, city, locality: thin });
    }
  }

  // -- landings -------------------------------------------------------------
  const landings: PageEntry[] = [];
  const thinLandings: PageEntry[] = [];
  const byOwnerLandings: PageEntry[] = [];
  const commercialLandings: PageEntry[] = [];
  const addLanding = async (criteria: LandingCriteria, bucket: "plain" | "owner" | "commercial") => {
    const page = await organicSearch(api, searchParams(criteria, 0));
    const total = page.results.totalElements;
    if (total === 0) return;
    const city = withListings.find((c) => c.slug === criteria.citySlug);
    const entry: PageEntry = {
      kind: total >= MIN_LISTINGS ? "landing" : "landing-thin",
      path: landingPath(criteria),
      index: total >= MIN_LISTINGS,
      total,
      city,
      locality: criteria.locality,
      criteria,
    };
    if (bucket === "owner") byOwnerLandings.push(entry);
    else if (bucket === "commercial") commercialLandings.push(entry);
    else (entry.index ? landings : thinLandings).push(entry);
  };
  for (const city of withListings.slice(0, 3)) {
    const base = { citySlug: city.slug, cityName: city.name };
    await addLanding({ ...base, listingType: "RENT", group: "flats" }, "plain");
    await addLanding({ ...base, listingType: "RENT", group: "flats", bedrooms: 2 }, "plain");
    await addLanding({ ...base, listingType: "SALE", group: "flats" }, "plain");
    await addLanding({ ...base, listingType: "SALE", group: "properties" }, "plain");
    await addLanding({ ...base, listingType: "RENT", group: "flats", byOwner: true }, "owner");
    await addLanding({ ...base, listingType: "RENT", group: "office-spaces" }, "commercial");
    const topLocality = localities.find((l) => l.city?.slug === city.slug)?.locality;
    if (topLocality) await addLanding({ ...base, listingType: "RENT", group: "flats", locality: topLocality }, "plain");
  }

  // -- listings ---------------------------------------------------------------
  const live = await organicSearch(api, { size: "100" });
  // Listings an e2e run posts (titles "E2E <runId> …", fixtures/run.ts) come and go while the suite runs, and the
  // sitemaps lag them by design; the manifest samples the seeded or real catalogue only.
  const runPosted = (l: Record<string, unknown>) => /\bE2E \S+ /.test(String(l.title ?? ""));
  const residential = live.results.content.filter((l) => !COMMERCIAL_TYPES.includes(String(l.propertyType)) && !runPosted(l));
  const picks = new Map<string, string>();
  for (const l of residential) {
    const key = `${l.listingType}/${l.sellerType}`;
    if (!picks.has(key)) picks.set(key, l.ref);
  }
  if (fixtures) {
    for (const name of ["scriptTitle", "noLocality", "liveRentAgentPublic", "liveSaleHouse"]) {
      if (fixtures.named[name]) picks.set(name, fixtures.named[name].ref);
    }
  }
  const detail = (ref: string) => api.get<SeoDetail>(`/seo/listings/${ref}`);
  const listings: PageEntry[] = [];
  for (const ref of new Set(picks.values())) {
    const d = await detail(ref);
    listings.push({ kind: "listing", path: listingPathOf(d), index: true, listing: d });
  }
  const commercialListings: PageEntry[] = [];
  for (const l of live.results.content.filter((x) => COMMERCIAL_TYPES.includes(String(x.propertyType)) && !runPosted(x)).slice(0, 2)) {
    const d = await detail(l.ref);
    commercialListings.push({ kind: "listing-commercial", path: listingPathOf(d), index: false, listing: d });
  }

  // -- error cases --------------------------------------------------------------
  // Seeded fixtures only: listings that e2e accounts posted and closed (owner keys are account ids) change
  // during the run, and the sitemaps catch up with them on their own schedule.
  const seeded = (l: { ownerKey?: string }) => !/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(String(l.ownerKey ?? ""));
  const goneRefs = fixtures
    ? fixtures.listings.filter((l) => seeded(l) && ["RENTED", "SOLD", "EXPIRED", "ARCHIVED"].includes(l.status)).map((l) => l.ref)
    : envList("E2E_GONE_REFS");
  const gone: GoneEntry[] = [];
  for (const ref of goneRefs) {
    const res = await api.fetch("GET", `/seo/listings/${ref}`);
    if (res.status() !== 410) continue;
    const body = (await res.json()) as { ref: string; slug: string; status: string; citySlug: string };
    const resolved = await api.fetch("GET", "/seo/listings/resolve", { params: { ref } });
    const id = resolved.ok() ? ((await resolved.json()) as { id: string }).id : "";
    gone.push({ path: listingPathOf(body), ref, id, status: body.status, citySlug: body.citySlug });
  }
  const notFoundRefs = fixtures
    ? fixtures.listings.filter((l) => seeded(l) && ["DRAFT", "PENDING_REVIEW"].includes(l.status)).map((l) => l.path)
    : envList("E2E_NOT_FOUND_REFS").map((r) => `/properties/${r}`);
  const notFoundPaths = [
    ...notFoundRefs,
    "/properties/2-bhk-apartment-for-rent-in-koramangala-bengaluru-zzzzzzz9",
    "/properties/zzzzzzz9",
    "/properties/00000000-0000-4000-8000-000000000000",
    "/properties/not-a-listing",
  ];
  const inactive = fixtures ? fixtures.cities.filter((c) => !c.active).map((c) => `/city/${c.slug}`) : [];
  const unknownCityPaths = ["/city/zz-nowhere", ...inactive];

  const placeMoves: Array<{ from: string; to: string }> = [];
  const alias = process.env.E2E_CITY_ALIAS ?? (isMock ? "bangalore=bengaluru" : "");
  if (alias) {
    const [from, to] = alias.split("=");
    placeMoves.push({ from: `/city/${from}`, to: `/city/${to}` });
  }
  const renamed = process.env.E2E_RENAMED_LOCALITY ?? (isMock ? "bengaluru/koramangala-6th-block=koramangala" : "");
  if (renamed) {
    const [from, toLocality] = renamed.split("=");
    placeMoves.push({ from: `/city/${from}`, to: `/city/${from.split("/")[0]}/${toLocality}` });
  }

  // DEC-114 d: the proxy resolves a landing's place as the page does, so each of these is one permanent hop.
  const landingMoves: Array<{ from: string; to: string }> = [];
  if (alias) {
    const [oldCity, city] = alias.split("=");
    const cityLanding = landings.find((e) => e.criteria?.citySlug === city && !e.criteria.locality && !e.criteria.bedrooms);
    if (cityLanding) {
      const old = cityLanding.path.replace(new RegExp(`-${city}$`), `-${oldCity}`);
      landingMoves.push({ from: old, to: cityLanding.path });
      const shouty = old.replace(/^\/(rent|buy)\/(\w)/, (_, kind: string, first: string) => `/${kind[0].toUpperCase()}${kind.slice(1)}/${first.toUpperCase()}`);
      landingMoves.push({ from: `${shouty}/?page=1`, to: cityLanding.path });
    }
    const localityLanding = landings.find((e) => e.criteria?.citySlug === city && e.criteria.locality);
    if (localityLanding) landingMoves.push({ from: localityLanding.path.replace(new RegExp(`-${city}$`), `-${oldCity}`), to: localityLanding.path });
  }
  if (renamed) {
    const [place, newLocality] = renamed.split("=");
    const [city, oldLocality] = place.split("/");
    const to = landingPath({ listingType: "RENT", group: "flats", citySlug: city, cityName: city, locality: { slug: newLocality, urlSlug: newLocality, name: newLocality, citySlug: city, count: 0 } });
    landingMoves.push({ from: to.replace(`-in-${newLocality}-`, `-in-${oldLocality}-`), to });
    const oldCity = alias && alias.split("=")[1] === city ? alias.split("=")[0] : "";
    if (oldCity) landingMoves.push({ from: to.replace(`-in-${newLocality}-${city}`, `-in-${oldLocality}-${oldCity}`), to });
  }

  const staticPages: PageEntry[] = STATIC_PATHS.map((path) => ({ kind: "static", path, index: true }));
  const home: PageEntry = { kind: "home", path: "/", index: true };
  const indexable = [home, ...cityEntries, ...localities, ...landings, ...listings, ...byOwnerLandings.filter((e) => e.index), ...commercialLandings.filter((e) => e.index)];
  const publicPages = [
    ...indexable,
    ...emptyCities,
    ...thinLocalities,
    ...thinLandings,
    ...byOwnerLandings.filter((e) => !e.index),
    ...commercialLandings.filter((e) => !e.index),
    ...commercialListings,
  ];

  return {
    isMock,
    home,
    cities: cityEntries,
    emptyCities,
    localities,
    thinLocalities,
    landings,
    thinLandings,
    byOwnerLandings,
    commercialLandings,
    listings,
    commercialListings,
    staticPages,
    privatePaths: PRIVATE_PATHS,
    gone,
    notFoundPaths,
    unknownCityPaths,
    placeMoves,
    landingMoves,
    liveForRedirects: listings.map((e) => e.listing!).slice(0, 2),
    indexable,
    publicPages,
  };
}
