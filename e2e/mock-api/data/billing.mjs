// Packages, live placements and orders (backlog §3.10, §3.14).
import { uuidFrom } from "../lib/util.mjs";

const P = (code, packageType, rupees, durationDays, listingQuota, slotsPerSurface, name, description) => ({
  id: uuidFrom(`package:${code}`),
  code,
  name,
  description,
  packageType,
  pricePaise: Math.round(rupees * 100),
  priceRupees: rupees,
  price: rupees,
  currency: "INR",
  durationDays,
  listingQuota,
  // DEC-05: "Verified" is no longer sold by any package.
  autoVerify: false,
  slotsPerSurface,
  surfaces: Object.keys(slotsPerSurface),
});

export const PACKAGES = [
  P("FREE_LISTING", "LISTING", 0, 365, 1, {}, "Free listing", "One live listing, so you can try the platform before paying for it."),
  P("LISTING_5", "LISTING", 999, 90, 5, {}, "Listing pack (5)", "Five live listings."),
  P("LISTING_25", "LISTING", 3499, 90, 25, {}, "Listing pack (25)", "Twenty-five live listings for a working agent."),
  P("BOOST_SEARCH", "BOOST", 499, 30, null, { SEARCH_TOP: 1 }, "Top of search", "Your listing appears above organic results for its city."),
  P("BOOST_CITY_HOME", "BOOST", 799, 30, null, { CITY_HOME_FEATURED: 1 }, "Feature on the city home page", "A slot in the featured rail on your city home page."),
  P("AUDIENCE_MAXIMIZER", "AUDIENCE_MAXIMIZER", 24999, 14, null, { CITY_HOME_FEATURED: 6, CITY_HOME_HERO: 1 }, "Audience Maximizer",
    "Your listing takes over the entire home page for a city: the hero banner and every featured slot, exclusively, for the whole period."),
  P("BOOST_LOCALITY", "BOOST", 299, 30, null, { LOCALITY_TOP: 1 }, "Locality spotlight", "Sit above organic results in one locality for 30 days."),
  P("CONQUEST", "BOOST", 1499, 30, null, { SIMILAR_RAIL: 1 }, "Similar-homes placement", "Appear in the similar-homes rail on comparable listings across the city."),
  P("SEARCH_SPOTLIGHT", "BOOST", 1999, 30, null, { SEARCH_SIDEBAR: 1 }, "Search sidebar", "The sidebar panel next to every search result page for a city."),
  P("ALERT_SPONSOR", "BOOST", 3999, 30, null, { ALERT_EMAIL: 1 }, "Alert sponsorship", "Featured inside saved-search alert emails for 30 days, nationwide."),
];

export const SURFACE_NAMES = {
  SEARCH_TOP: "Top of search",
  LOCALITY_TOP: "Locality spotlight",
  SEARCH_SIDEBAR: "Search sidebar",
  SIMILAR_RAIL: "Similar homes",
  ALERT_EMAIL: "Alert emails",
  CITY_HOME_HERO: "City home hero",
  CITY_HOME_FEATURED: "City home featured",
  NATIONAL_HOME_HERO: "National home hero",
};

export const ALL_SURFACES = Object.keys(SURFACE_NAMES);
/** Backend default for NIVAS_PLACEMENT_SURFACES_LIVE (§3.18). */
export const DEFAULT_LIVE_SURFACES = ["CITY_HOME_HERO", "CITY_HOME_FEATURED", "NATIONAL_HOME_HERO"];

/** Capacity per (surface, scope), from the slot table in §3.10. */
export const CAPACITY = {
  SEARCH_TOP: 3,
  LOCALITY_TOP: 2,
  SEARCH_SIDEBAR: 1,
  SIMILAR_RAIL: 2,
  ALERT_EMAIL: 1,
  CITY_HOME_HERO: 1,
  CITY_HOME_FEATURED: 6,
  NATIONAL_HOME_HERO: 1,
};

const PL = (key, surface, scopeKey, listingRef, packageCode, orderKey, fields = {}) => ({
  placementId: uuidFrom(`placement:${key}`),
  key,
  surface,
  scopeKey,
  listingRef,
  packageCode,
  orderKey,
  slotIndex: 0,
  startsOn: "2026-12-01",
  endsOn: "2026-12-31",
  status: "LIVE",
  ...fields,
});

/**
 * Live placements. One SEARCH_TOP placement is on a RENTED listing and must
 * never be served (T-02).
 */
export const PLACEMENTS = [
  PL("st-blr-kora-2bhk", "SEARCH_TOP", "bengaluru", "b1r2k0a1", "BOOST_SEARCH", "owner-paid-search"),
  PL("st-blr-hsr-2bhk", "SEARCH_TOP", "bengaluru", "b1r3h5r1", "BOOST_SEARCH", "owner-paid-search-2", { slotIndex: 1 }),
  PL("st-blr-hsr-sale", "SEARCH_TOP", "bengaluru", "b1r3h5r4", "BOOST_SEARCH", "owner-paid-search-3", { slotIndex: 2 }),
  PL("st-blr-wf-house", "SEARCH_TOP", "bengaluru", "b1w5f1a4", "BOOST_SEARCH", "owner2-paid-search"),
  PL("st-blr-gone", "SEARCH_TOP", "bengaluru", "g0ne0001", "BOOST_SEARCH", "owner-paid-search-gone"),
  PL("st-pune-baner", "SEARCH_TOP", "pune", "p1bnr0a3", "BOOST_SEARCH", "agent-paid-search-pune"),
  PL("lt-kora-2bhk", "LOCALITY_TOP", "bengaluru-koramangala", "b1r2k0a4", "BOOST_LOCALITY", "owner-paid-locality"),
  PL("lt-kora-1bhk", "LOCALITY_TOP", "bengaluru-koramangala", "b1r1k0a5", "BOOST_LOCALITY", "owner-paid-locality-2", { slotIndex: 1 }),
  PL("ss-blr-hsr-3bhk", "SEARCH_SIDEBAR", "bengaluru", "b1r3h5r2", "SEARCH_SPOTLIGHT", "agent-paid-spotlight"),
  PL("sr-blr-kora-agent", "SIMILAR_RAIL", "bengaluru", "b1r2k0a3", "CONQUEST", "agent-paid-conquest"),
  PL("sr-blr-hsr-3bhk", "SIMILAR_RAIL", "bengaluru", "b1r3h5r2", "CONQUEST", "agent-paid-conquest-2", { slotIndex: 1 }),
  PL("sr-blr-wf-house", "SIMILAR_RAIL", "bengaluru", "b1w5f1a4", "CONQUEST", "owner2-paid-conquest"),
  PL("ae-national", "ALERT_EMAIL", "", "b1r3h5r1", "ALERT_SPONSOR", "owner-paid-alert"),
  PL("ch-mumbai-hero", "CITY_HOME_HERO", "mumbai", "m1b4ndr2", "AUDIENCE_MAXIMIZER", "agent-paid-takeover"),
  PL("cf-blr-1", "CITY_HOME_FEATURED", "bengaluru", "b1r2k0a1", "BOOST_CITY_HOME", "owner-paid-cityhome"),
  PL("cf-blr-2", "CITY_HOME_FEATURED", "bengaluru", "b1w5f1a3", "BOOST_CITY_HOME", "agent-paid-cityhome", { slotIndex: 1 }),
  PL("nh-hero", "NATIONAL_HOME_HERO", "", "k7m2x9qa", "BOOST_CITY_HOME", "owner-paid-national"),
];

const O = (key, buyerKey, packageCode, status, fields = {}) => ({
  id: uuidFrom(`order:${key}`),
  key,
  buyerKey,
  packageCode,
  status,
  listingRef: null,
  city: null,
  failureReason: null,
  paidAt: status === "PAID" || status === "REFUNDED" ? "2026-12-01T10:05:00Z" : null,
  createdAt: "2026-12-01T10:00:00Z",
  expiresAt: "2026-12-01T10:30:00Z",
  refundedAt: null,
  couponCode: null,
  discountPaise: 0,
  gatewayOrderId: `order_${key.replace(/[^a-z0-9]/gi, "").slice(0, 14)}`,
  creditNotes: [],
  ...fields,
});

/** Orders in every state (QA2-H). Placements point back at these by `orderKey`. */
export const ORDERS = [
  O("owner-paid-search", "owner", "BOOST_SEARCH", "PAID", { listingRef: "b1r2k0a1" }),
  O("owner-paid-search-2", "owner", "BOOST_SEARCH", "PAID", { listingRef: "b1r3h5r1" }),
  O("owner-paid-search-3", "owner", "BOOST_SEARCH", "PAID", { listingRef: "b1r3h5r4" }),
  O("owner-paid-search-gone", "owner", "BOOST_SEARCH", "PAID", { listingRef: "g0ne0001" }),
  O("owner-paid-locality", "owner", "BOOST_LOCALITY", "PAID", { listingRef: "b1r2k0a4" }),
  O("owner-paid-locality-2", "owner", "BOOST_LOCALITY", "PAID", { listingRef: "b1r1k0a5" }),
  O("owner-paid-alert", "owner", "ALERT_SPONSOR", "PAID", { listingRef: "b1r3h5r1" }),
  O("owner-paid-cityhome", "owner", "BOOST_CITY_HOME", "PAID", { listingRef: "b1r2k0a1" }),
  O("owner-paid-national", "owner", "BOOST_CITY_HOME", "PAID", { listingRef: "k7m2x9qa" }),
  O("owner-paid-plan", "owner", "LISTING_5", "PAID"),
  O("owner-pending", "owner", "BOOST_SEARCH", "PENDING", { listingRef: "b1r3h5r3", createdAt: "2026-12-16T15:00:00Z", expiresAt: "2099-01-01T00:00:00Z" }),
  O("owner-failed", "owner", "BOOST_LOCALITY", "FAILED", { listingRef: "b1r2k0a2", failureReason: "payment_declined" }),
  O("owner-expired", "owner", "SEARCH_SPOTLIGHT", "EXPIRED", { listingRef: "b1r2k0a1", failureReason: "order_expired" }),
  O("owner-cancelled", "owner", "CONQUEST", "CANCELLED", { listingRef: "b1r2k0a4" }),
  O("owner-refunded", "owner", "BOOST_SEARCH", "REFUNDED", {
    listingRef: "b1n0ff2a", refundedAt: "2026-12-03T10:00:00Z",
    // The backend's CreditNote shape (be2 79c4126): `amount` in rupees beside the paise.
    creditNotes: [{ id: uuidFrom("credit-note:owner-refunded"), number: "NIVCN/2026-27/000001", placementId: null, invoiceNumber: "NIV/2026-27/REFUND",
      reason: "LISTING_CLOSED", daysUnused: 30, daysBooked: 30, currency: "INR", amount: 499, totalPaise: 49900, taxablePaise: 42288, cgstPaise: 3806,
      sgstPaise: 3806, igstPaise: 0, issuedAt: "2026-12-03T10:00:00Z" }],
  }),
  O("owner2-paid-search", "owner2", "BOOST_SEARCH", "PAID", { listingRef: "b1w5f1a4" }),
  O("owner2-paid-conquest", "owner2", "CONQUEST", "PAID", { listingRef: "b1w5f1a4" }),
  O("agent-paid-search-pune", "agent", "BOOST_SEARCH", "PAID", { listingRef: "p1bnr0a3" }),
  O("agent-paid-spotlight", "agent", "SEARCH_SPOTLIGHT", "PAID", { listingRef: "b1r3h5r2" }),
  O("agent-paid-conquest", "agent", "CONQUEST", "PAID", { listingRef: "b1r2k0a3" }),
  O("agent-paid-conquest-2", "agent", "CONQUEST", "PAID", { listingRef: "b1r3h5r2" }),
  O("agent-paid-takeover", "agent", "AUDIENCE_MAXIMIZER", "PAID", { listingRef: "m1b4ndr2", city: "mumbai" }),
  O("agent-paid-cityhome", "agent", "BOOST_CITY_HOME", "PAID", { listingRef: "b1w5f1a3" }),
];
