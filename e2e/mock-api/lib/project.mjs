// Projections from a stored listing row to the public shapes of backlog §3.2
// and §3.4. Personal data never leaves through these: no owner id, phone or
// email, and a PRIVATE address keeps only a 2-dp location.
import { cityBySlug, localityBySlug } from "../data/places.mjs";
import { displayName } from "../data/users.mjs";
import { round } from "./util.mjs";

export const GONE_STATUSES = new Set(["SOLD", "RENTED", "ARCHIVED", "EXPIRED"]);

export function isLive(listing) {
  return listing.status === "ACTIVE" && Boolean(cityBySlug(listing.citySlug)?.active);
}

/** Once published and now closed: 410 (DEC-02). */
export function isGone(listing) {
  return GONE_STATUSES.has(listing.status) && Boolean(listing.publishedAt);
}

export function sellerOf(state, listing) {
  const owner = state.userByKey(listing.ownerKey);
  const type = owner?.role === "AGENT" ? "AGENT" : "OWNER";
  return {
    displayName: displayName(owner, type),
    type,
    phoneVerified: Boolean(owner?.phoneVerified),
    agencyName: type === "AGENT" ? owner.agencyName ?? null : null,
    reraNumber: type === "AGENT" ? owner.agentReraNumber ?? null : null,
    reraState: type === "AGENT" ? owner.agentReraState ?? null : null,
  };
}

function location(listing) {
  if (listing.latitude == null || listing.longitude == null) return { latitude: null, longitude: null };
  const places = listing.addressVisibility === "PUBLIC" ? 3 : 2;
  return { latitude: round(listing.latitude, places), longitude: round(listing.longitude, places) };
}

export function pricePerSqft(listing) {
  return listing.carpetAreaSqft ? round(listing.price / listing.carpetAreaSqft, 2) : null;
}

/** GET /api/v1/seo/listings/{ref} (§3.2). */
export function seoDetail(state, listing) {
  const city = cityBySlug(listing.citySlug);
  const locality = listing.localitySlug ? localityBySlug(listing.localitySlug) : null;
  return {
    id: listing.id,
    ref: listing.ref,
    slug: listing.slug,
    status: listing.status,
    listingType: listing.listingType,
    propertyType: listing.propertyType,
    title: listing.title,
    description: listing.description,
    price: listing.price,
    pricePerSqft: pricePerSqft(listing),
    maintenanceMonthly: listing.maintenanceMonthly,
    securityDeposit: listing.securityDeposit,
    priceNegotiable: listing.priceNegotiable,
    availableFrom: listing.availableFrom,
    bedrooms: listing.bedrooms,
    bathrooms: listing.bathrooms,
    balconies: listing.balconies,
    furnishing: listing.furnishing,
    carpetAreaSqft: listing.carpetAreaSqft,
    builtUpAreaSqft: listing.builtUpAreaSqft,
    floorNumber: listing.floorNumber,
    totalFloors: listing.totalFloors,
    ageYears: listing.ageYears,
    facing: listing.facing,
    possessionStatus: listing.possessionStatus,
    tenantPreference: listing.tenantPreference,
    reraId: listing.reraId,
    city: { slug: city.slug, name: city.name, state: city.state },
    locality: locality ? { slug: locality.slug, urlSlug: locality.urlSlug, name: locality.name } : null,
    addressVisibility: listing.addressVisibility,
    addressLine: listing.addressVisibility === "PUBLIC" ? listing.addressLine : null,
    pincode: listing.pincode,
    ...location(listing),
    amenities: listing.amenities,
    // `og` only for uploaded media (§3.2): absent, not null, otherwise.
    images: listing.images.map(({ og, ...image }) => (og ? { ...image, og } : image)),
    seller: sellerOf(state, listing),
    contactPreference: listing.contactPreference,
    publishedAt: listing.publishedAt,
    updatedAt: listing.updatedAt,
    expiresAt: listing.expiresAt,
  };
}

/** The 410 body, which is also `GoneInfo` for renderGonePage (§3.2). */
export function goneInfo(listing) {
  return {
    code: "listing_gone",
    ref: listing.ref,
    slug: listing.slug,
    status: listing.status,
    closedAt: listing.closedAt,
    citySlug: listing.citySlug,
    localityUrlSlug: listing.localityUrlSlug,
    listingType: listing.listingType,
    propertyType: listing.propertyType,
    bedrooms: listing.bedrooms,
  };
}

/** `PropertySummary` (§3.4): every card on every surface. */
export function summary(state, listing) {
  const city = cityBySlug(listing.citySlug);
  const locality = listing.localitySlug ? localityBySlug(listing.localitySlug) : null;
  const seller = sellerOf(state, listing);
  return {
    id: listing.id,
    ref: listing.ref,
    slug: listing.slug,
    title: listing.title,
    citySlug: listing.citySlug,
    city: city.name,
    localitySlug: locality?.slug ?? null,
    localityUrlSlug: locality?.urlSlug ?? null,
    localityName: locality?.name ?? null,
    sellerType: seller.type,
    listingType: listing.listingType,
    propertyType: listing.propertyType,
    price: listing.price,
    pricePerSqft: pricePerSqft(listing),
    bedrooms: listing.bedrooms,
    bathrooms: listing.bathrooms,
    areaSqft: listing.carpetAreaSqft,
    carpetAreaSqft: listing.carpetAreaSqft,
    furnishing: listing.furnishing,
    ...location(listing),
    verified: false,
    possessionStatus: listing.possessionStatus,
    priceDropPercent: 0,
    imageCount: listing.images.length,
    coverImageUrl: listing.images[0]?.url ?? null,
    viewCount: listing.viewCount,
    publishedAt: listing.publishedAt,
    distanceKm: null,
    score: null,
  };
}

function localityResponse(listing) {
  const locality = listing.localitySlug ? localityBySlug(listing.localitySlug) : null;
  if (!locality) return null;
  const city = cityBySlug(listing.citySlug);
  return {
    id: locality.id, slug: locality.slug, urlSlug: locality.urlSlug, name: locality.name,
    city: city.name, state: city.state, latitude: locality.latitude, longitude: locality.longitude,
  };
}

/** GET /api/v1/properties/{id}: the old public detail, now without `owner` (§3.2, BE1-05). */
export function publicDetail(state, listing) {
  const city = cityBySlug(listing.citySlug);
  const detail = seoDetail(state, listing);
  return {
    ...detail,
    city: city.name,
    citySlug: city.slug,
    state: city.state,
    locality: localityResponse(listing),
    localityUrlSlug: listing.localityUrlSlug,
    images: listing.images.map((image, i) => ({ id: `${listing.id}-img-${i}`, url: image.url, caption: image.caption, position: i, width: image.width, height: image.height })),
    verified: false,
    viewCount: listing.viewCount,
    createdAt: listing.createdAt,
  };
}

/** The seller's own view (`/manage`, create/update responses): exact address and settings. */
export function ownerDetail(state, listing) {
  const owner = state.userByKey(listing.ownerKey);
  return {
    ...publicDetail(state, listing),
    addressLine: listing.addressLine,
    latitude: listing.latitude,
    longitude: listing.longitude,
    conquestOptOut: listing.conquestOptOut,
    closedReason: listing.closedReason,
    owner: { id: owner?.id ?? null, fullName: owner?.fullName ?? null, phone: owner?.phone ?? null },
  };
}

/** Items of GET /api/v1/properties/mine. */
export function ownerListing(listing) {
  return {
    id: listing.id,
    ref: listing.ref,
    slug: listing.slug,
    citySlug: listing.citySlug,
    title: listing.title,
    status: listing.status,
    listingType: listing.listingType,
    propertyType: listing.propertyType,
    price: listing.price,
    city: cityBySlug(listing.citySlug)?.name ?? listing.citySlug,
    viewCount: listing.viewCount,
    imageCount: listing.images.length,
    publishedAt: listing.publishedAt,
    expiresAt: listing.expiresAt,
    closedReason: listing.closedReason,
    updatedAt: listing.updatedAt,
  };
}

/** Engagement-service card (shortlist, recently viewed). */
export function listingCard(state, listing) {
  const s = summary(state, listing);
  return { ...s, status: listing.status, available: listing.status === "ACTIVE" };
}

export function page(content, pageIndex, size, total) {
  const totalPages = size > 0 ? Math.ceil(total / size) : 0;
  return { content, page: pageIndex, size, totalElements: total, totalPages, hasNext: pageIndex + 1 < totalPages };
}

export function paginate(items, query, defaultSize = 20) {
  const pageIndex = Math.max(0, Number(query.get("page") ?? 0) || 0);
  const size = Math.max(0, Number(query.get("size") ?? defaultSize) || defaultSize);
  return page(items.slice(pageIndex * size, pageIndex * size + size), pageIndex, size, items.length);
}
