// The listing fixtures. Each row is one listing with every field the backend
// stores; the routes project it into the public shapes (SEO detail, summary,
// owner views). Image URLs start with "@origin/" and are made absolute per
// request (see lib/http.mjs), so they point at whichever port the mock runs on.
//
// States covered (QA2-B): LIVE rent/sale of every property type, an AGENT
// listing, PRIVATE and PUBLIC addresses, a title containing </script>, an
// ENQUIRY_ONLY seller, OFFICE and SHOP listings, GONE (RENTED, SOLD, EXPIRED,
// moderation takedown), NOT_FOUND (DRAFT, PENDING_REVIEW), a city-only
// listing, the Mumbai takeover city, a thin locality (Hebbal: 1 listing) and
// Jaipur (registry city with 0 listings).
import { REF_PATTERN, listingSlug, uuidFrom } from "../lib/util.mjs";
import { localityBySlug } from "./places.mjs";

const PUBLISHED = "2026-12-10T09:00:00Z";
const UPDATED = "2026-12-16T14:06:43Z";

const DEFAULTS = {
  status: "ACTIVE",
  description:
    "A well kept home with good light and ventilation, close to schools, shops and public transport. " +
    "Water supply is reliable and the building has a lift and covered parking. Visits by appointment.",
  maintenanceMonthly: null,
  securityDeposit: null,
  priceNegotiable: false,
  availableFrom: "2027-01-01",
  bathrooms: null,
  balconies: 1,
  furnishing: "SEMI_FURNISHED",
  carpetAreaSqft: null,
  builtUpAreaSqft: null,
  floorNumber: 2,
  totalFloors: 5,
  ageYears: 5,
  facing: "EAST",
  possessionStatus: "READY_TO_MOVE",
  tenantPreference: null,
  reraId: null,
  addressVisibility: "PRIVATE",
  amenities: ["LIFT", "PARKING"],
  contactPreference: "PHONE_AND_ENQUIRY",
  conquestOptOut: false,
  publishedAt: PUBLISHED,
  updatedAt: UPDATED,
  createdAt: "2026-12-09T08:00:00Z",
  closedAt: null,
  closedReason: null,
  takedownReason: null,
  viewCount: 0,
  version: 3,
  uploadedMedia: false,
  imageCount: 3,
};

function make(ref, spec) {
  if (!REF_PATTERN.test(ref)) throw new Error(`fixture ref ${ref} is not a valid ref`);
  const row = { ...DEFAULTS, ...spec, ref };
  row.id = spec.id ?? uuidFrom(`listing:${ref}`);
  const locality = row.localitySlug ? localityBySlug(row.localitySlug) : null;
  if (row.localitySlug && !locality) throw new Error(`fixture ${ref}: unknown locality ${row.localitySlug}`);
  row.localityUrlSlug = locality?.urlSlug ?? null;
  row.slug = listingSlug({ ...row, localityUrlSlug: row.localityUrlSlug });
  row.pincode = row.pincode ?? locality?.pincode ?? null;
  row.latitude = row.latitude ?? (locality ? locality.latitude + 0.0042 : null);
  row.longitude = row.longitude ?? (locality ? locality.longitude + 0.0031 : null);
  if (row.bathrooms === null && row.bedrooms) row.bathrooms = row.bedrooms;
  if (!row.carpetAreaSqft && row.bedrooms) row.carpetAreaSqft = 450 * row.bedrooms;
  if (!row.expiresAt && row.publishedAt) {
    const d = new Date(row.publishedAt);
    d.setUTCDate(d.getUTCDate() + 90);
    row.expiresAt = d.toISOString().replace(/\.\d{3}Z$/, "Z");
  }
  row.images = Array.from({ length: row.imageCount }, (_, i) => ({
    url: `@origin/__img/${ref}/${i + 1}.jpg`,
    caption: i === 0 ? null : `Photo ${i + 1}`,
    width: 1200,
    height: 800,
    position: i,
    og: row.uploadedMedia ? `@origin/__img/${ref}/og.jpg` : null,
  }));
  return row;
}

const rent = (bedrooms, propertyType = "APARTMENT") => ({ listingType: "RENT", bedrooms, propertyType });
const sale = (bedrooms, propertyType = "APARTMENT") => ({ listingType: "SALE", bedrooms, propertyType });

export const LISTING_FIXTURES = [
  // -- Bengaluru: Koramangala (indexable locality, by-owner landing has >= 3) --
  make("k7m2x9qa", {
    // The backlog §3.2 example, field for field.
    id: "19574e64-c30e-413e-8464-0b9e785fc5af",
    ...sale(3, "INDEPENDENT_HOUSE"),
    title: "Sunlit 3 BHK near the metro in Koramangala",
    price: 15400000, carpetAreaSqft: 1314, builtUpAreaSqft: 1500, floorNumber: 1, totalFloors: 2, bathrooms: 3,
    citySlug: "bengaluru", localitySlug: "bengaluru-koramangala",
    addressLine: "12, 4th Cross, 5th Block, Koramangala", pincode: "560034", latitude: 12.9412, longitude: 77.6294,
    ownerKey: "owner", uploadedMedia: true, viewCount: 41,
  }),
  make("b1r2k0a1", {
    ...rent(2), title: "Spacious 2 BHK flat near Sony World signal", price: 63500, carpetAreaSqft: 900,
    citySlug: "bengaluru", localitySlug: "bengaluru-koramangala", addressLine: "45, 1st Main, 7th Block, Koramangala",
    ownerKey: "owner", securityDeposit: 300000, maintenanceMonthly: 3500, tenantPreference: "FAMILY",
    publishedAt: "2026-12-14T09:00:00Z", viewCount: 120,
  }),
  make("b1r2k0a2", {
    ...rent(2), title: "Bright 2 BHK </script><script>alert(1)</script> near Forum Mall", price: 52000,
    citySlug: "bengaluru", localitySlug: "bengaluru-koramangala", addressLine: "9, 6th Block, Koramangala",
    ownerKey: "owner", publishedAt: "2026-12-13T09:00:00Z", viewCount: 64,
  }),
  make("b1r2k0a3", {
    ...rent(2), title: "Furnished 2 BHK with balcony in Koramangala 4th Block", price: 45000, furnishing: "FULLY_FURNISHED",
    citySlug: "bengaluru", localitySlug: "bengaluru-koramangala", addressVisibility: "PUBLIC", addressLine: "188, 5th Cross, Koramangala 4th Block",
    ownerKey: "agent", publishedAt: "2026-12-12T09:00:00Z", viewCount: 33,
  }),
  make("b1r2k0a4", {
    ...rent(2), title: "Quiet 2 BHK on a tree-lined street", price: 42000, furnishing: "UNFURNISHED",
    citySlug: "bengaluru", localitySlug: "bengaluru-koramangala", addressLine: "3, 2nd Cross, 3rd Block, Koramangala",
    ownerKey: "owner", publishedAt: "2026-12-11T09:00:00Z", viewCount: 25,
  }),
  make("b1r2k0a6", {
    // ENQUIRY_ONLY seller who also opted out of conquest ads (F-46).
    ...rent(2), title: "2 BHK for a family, enquiries only", price: 47000,
    citySlug: "bengaluru", localitySlug: "bengaluru-koramangala", addressLine: "77, 8th Block, Koramangala",
    ownerKey: "owner2", contactPreference: "ENQUIRY_ONLY", conquestOptOut: true, publishedAt: "2026-12-09T09:00:00Z", viewCount: 12,
  }),
  make("b1r1k0a5", {
    ...rent(1), title: "Compact 1 BHK for a working professional", price: 28000,
    citySlug: "bengaluru", localitySlug: "bengaluru-koramangala", addressLine: "21, 1st Block, Koramangala",
    ownerKey: "owner", publishedAt: "2026-12-08T09:00:00Z", viewCount: 30, tenantPreference: "BACHELORS",
  }),

  // -- Bengaluru: HSR Layout --
  make("b1r3h5r1", {
    ...rent(2), title: "2 BHK near HSR BDA complex", price: 38000,
    citySlug: "bengaluru", localitySlug: "bengaluru-hsr-layout", addressLine: "14, 27th Main, Sector 2, HSR Layout",
    ownerKey: "owner", publishedAt: "2026-12-15T09:00:00Z", viewCount: 58,
  }),
  make("b1r3h5r2", {
    ...rent(3), title: "3 BHK with club house in HSR Sector 7", price: 61000,
    citySlug: "bengaluru", localitySlug: "bengaluru-hsr-layout", addressVisibility: "PUBLIC", addressLine: "Tower B, Green Glen, Sector 7, HSR Layout",
    ownerKey: "agent", publishedAt: "2026-12-07T09:00:00Z", amenities: ["LIFT", "PARKING", "CLUBHOUSE", "GYM"], viewCount: 22,
  }),
  make("b1r3h5r3", {
    ...rent(5, "PENTHOUSE"), title: "Five bedroom penthouse with a private terrace", price: 150000, floorNumber: 14, totalFloors: 14,
    citySlug: "bengaluru", localitySlug: "bengaluru-hsr-layout", addressLine: "Penthouse, Skyline Towers, HSR Layout",
    ownerKey: "owner", publishedAt: "2026-12-06T09:00:00Z", viewCount: 9,
  }),
  make("b1r3h5r4", {
    ...sale(2), title: "2 BHK resale flat in HSR Layout", price: 9500000,
    citySlug: "bengaluru", localitySlug: "bengaluru-hsr-layout", addressLine: "302, Lake View Apartments, HSR Layout",
    ownerKey: "owner", publishedAt: "2026-12-05T09:00:00Z", viewCount: 18,
  }),

  // -- Bengaluru: Hebbal is the thin locality (1 listing, below the index threshold of 3) --
  make("b1h3bba1", {
    ...rent(2), title: "2 BHK close to Hebbal flyover", price: 30000,
    citySlug: "bengaluru", localitySlug: "bengaluru-hebbal", addressLine: "5, Kempapura Main Road, Hebbal",
    ownerKey: "owner2", publishedAt: "2026-12-04T09:00:00Z", viewCount: 7,
  }),

  // -- Bengaluru: Whitefield (studio, plot, villa with project RERA, house) --
  make("b1w5f1a1", {
    ...sale(null, "PLOT"), title: "Residential plot in a gated layout", price: 6500000, carpetAreaSqft: 1200, furnishing: null,
    floorNumber: null, totalFloors: null, citySlug: "bengaluru", localitySlug: "bengaluru-whitefield", addressLine: "Plot 41, Palm Meadows Layout, Whitefield",
    ownerKey: "owner", publishedAt: "2026-12-03T09:00:00Z", amenities: ["GATED_COMMUNITY"], viewCount: 11,
  }),
  make("b1w5f1a2", {
    ...rent(0, "STUDIO"), title: "Furnished studio near ITPL", price: 18000, carpetAreaSqft: 420, furnishing: "FULLY_FURNISHED",
    citySlug: "bengaluru", localitySlug: "bengaluru-whitefield", addressLine: "Studio 7, ITPL Main Road, Whitefield",
    ownerKey: "owner", publishedAt: "2026-12-02T09:00:00Z", viewCount: 14,
  }),
  make("b1w5f1a3", {
    ...sale(4, "VILLA"), title: "New-launch 4 BHK villa in a gated community", price: 31000000, possessionStatus: "UNDER_CONSTRUCTION",
    reraId: "PRM/KA/RERA/1251/446/PR/171014/000123", citySlug: "bengaluru", localitySlug: "bengaluru-whitefield",
    addressVisibility: "PUBLIC", addressLine: "Villa 12, Prestige Lakeside, Whitefield",
    ownerKey: "agent", publishedAt: "2026-12-01T09:00:00Z", amenities: ["SWIMMING_POOL", "CLUBHOUSE", "GATED_COMMUNITY"], viewCount: 19,
  }),
  make("b1w5f1a4", {
    ...rent(3, "INDEPENDENT_HOUSE"), title: "Independent 3 BHK house with a garden", price: 70000,
    citySlug: "bengaluru", localitySlug: "bengaluru-whitefield", addressLine: "88, Varthur Road, Whitefield",
    ownerKey: "owner2", publishedAt: "2026-11-30T09:00:00Z", viewCount: 6,
  }),

  // -- Bengaluru: Indiranagar (commercial details stay noindex) --
  make("b1n0ff1a", {
    ...rent(null, "OFFICE"), title: "Plug-and-play office for 40 seats", price: 120000, carpetAreaSqft: 2400, furnishing: "FULLY_FURNISHED",
    citySlug: "bengaluru", localitySlug: "bengaluru-indiranagar", addressVisibility: "PUBLIC", addressLine: "3rd Floor, 100 Feet Road, Indiranagar",
    ownerKey: "agent", publishedAt: "2026-11-29T09:00:00Z", viewCount: 5,
  }),
  make("b1n5h0p1", {
    ...rent(null, "SHOP"), title: "Ground floor shop on 12th Main", price: 85000, carpetAreaSqft: 600, furnishing: "UNFURNISHED",
    floorNumber: 0, citySlug: "bengaluru", localitySlug: "bengaluru-indiranagar", addressVisibility: "PUBLIC", addressLine: "Shop 4, 12th Main, Indiranagar",
    ownerKey: "owner", publishedAt: "2026-11-28T09:00:00Z", viewCount: 4,
  }),
  make("b1n0ff2a", {
    ...sale(3), title: "3 BHK apartment off CMH Road", price: 21000000,
    citySlug: "bengaluru", localitySlug: "bengaluru-indiranagar", addressLine: "501, Lakshmi Residency, CMH Road",
    ownerKey: "owner", publishedAt: "2026-11-27T09:00:00Z", viewCount: 15,
  }),

  // -- Bengaluru: no locality (slug ends "-in-bengaluru") --
  make("b1c00a01", {
    ...rent(2), title: "2 BHK in north Bengaluru", price: 33000, citySlug: "bengaluru", localitySlug: null,
    addressLine: "Near Yelahanka New Town", pincode: "560064", latitude: 13.1, longitude: 77.59,
    ownerKey: "owner", publishedAt: "2026-11-26T09:00:00Z", viewCount: 3,
  }),

  // -- GONE: once published, now closed -> 410 --
  make("g0ne0001", {
    ...rent(2), status: "RENTED", title: "2 BHK that has been rented out", price: 40000,
    citySlug: "bengaluru", localitySlug: "bengaluru-koramangala", addressLine: "60, 5th Block, Koramangala",
    ownerKey: "owner", closedAt: "2026-12-15T12:00:00Z", closedReason: "RENTED_HERE",
  }),
  make("g0ne0002", {
    ...sale(3), status: "SOLD", title: "3 BHK that has been sold", price: 12500000,
    citySlug: "bengaluru", localitySlug: "bengaluru-hsr-layout", addressLine: "11, Sector 3, HSR Layout",
    ownerKey: "owner", closedAt: "2026-12-14T12:00:00Z", closedReason: "SOLD_HERE",
  }),
  make("g0ne0003", {
    ...rent(1), status: "EXPIRED", title: "1 BHK whose listing expired", price: 21000,
    citySlug: "bengaluru", localitySlug: "bengaluru-whitefield", addressLine: "2, Hope Farm, Whitefield",
    ownerKey: "owner", publishedAt: "2026-09-01T09:00:00Z", expiresAt: "2026-11-30T09:00:00Z", closedAt: "2026-11-30T09:00:00Z", closedReason: "EXPIRED",
  }),
  make("g0ne0004", {
    ...rent(2), status: "ARCHIVED", title: "2 BHK taken down by moderation", price: 39000,
    citySlug: "bengaluru", localitySlug: "bengaluru-indiranagar", addressLine: "7, Double Road, Indiranagar",
    ownerKey: "owner2", closedAt: "2026-12-13T12:00:00Z", closedReason: "TAKEDOWN", takedownReason: "FRAUD",
  }),

  // -- NOT_FOUND: never published, or auto-hidden pending review -> 404 --
  make("dr4ft001", {
    ...rent(2), status: "DRAFT", title: "Draft 2 BHK never published", price: 35000, publishedAt: null, expiresAt: null,
    citySlug: "bengaluru", localitySlug: "bengaluru-koramangala", addressLine: "Draft address", ownerKey: "owner",
  }),
  make("pend0001", {
    ...rent(2), status: "PENDING_REVIEW", title: "2 BHK hidden after reports", price: 36000,
    citySlug: "bengaluru", localitySlug: "bengaluru-hsr-layout", addressLine: "Hidden address", ownerKey: "owner2",
  }),

  // -- Mumbai: the takeover city --
  make("m1b4ndr1", {
    ...rent(2), title: "Sea-facing 2 BHK in Bandra West", price: 95000,
    citySlug: "mumbai", localitySlug: "mumbai-bandra-west", addressLine: "Carter Road, Bandra West",
    ownerKey: "owner", publishedAt: "2026-12-15T10:00:00Z", viewCount: 80,
  }),
  make("m1b4ndr2", {
    ...sale(3), title: "3 BHK in a redeveloped tower near Linking Road", price: 52000000,
    citySlug: "mumbai", localitySlug: "mumbai-bandra-west", addressVisibility: "PUBLIC", addressLine: "Tower A, Linking Road, Bandra West",
    ownerKey: "agent", publishedAt: "2026-12-12T10:00:00Z", viewCount: 44,
  }),
  make("m1and3r1", {
    ...rent(1), title: "1 BHK near Andheri station", price: 42000,
    citySlug: "mumbai", localitySlug: "mumbai-andheri-west", addressLine: "Lokhandwala, Andheri West",
    ownerKey: "owner", publishedAt: "2026-12-11T10:00:00Z", viewCount: 37,
  }),
  make("m1and3r2", {
    ...rent(2), title: "2 BHK with parking in Andheri West", price: 65000,
    citySlug: "mumbai", localitySlug: "mumbai-andheri-west", addressLine: "Four Bungalows, Andheri West",
    ownerKey: "owner2", publishedAt: "2026-12-10T10:00:00Z", viewCount: 29,
  }),
  make("m1pwa1a1", {
    ...sale(2), title: "2 BHK with lake view in Powai", price: 18500000,
    citySlug: "mumbai", localitySlug: "mumbai-powai", addressLine: "Hiranandani Gardens, Powai",
    ownerKey: "owner", publishedAt: "2026-12-09T10:00:00Z", viewCount: 21,
  }),

  // -- Pune: three offices for sale (commercial landing >= 3) and three flats for sale --
  make("p1bnr0f1", {
    ...sale(null, "OFFICE"), title: "Office floor in a Baner business park", price: 12000000, carpetAreaSqft: 1800, furnishing: "UNFURNISHED",
    citySlug: "pune", localitySlug: "pune-baner", addressVisibility: "PUBLIC", addressLine: "Business Bay, Baner Road",
    ownerKey: "agent", publishedAt: "2026-12-14T10:00:00Z",
  }),
  make("p1bnr0f2", {
    ...sale(null, "OFFICE"), title: "Small office near Baner high street", price: 9800000, carpetAreaSqft: 900, furnishing: "SEMI_FURNISHED",
    citySlug: "pune", localitySlug: "pune-baner", addressLine: "Baner High Street", ownerKey: "owner", publishedAt: "2026-12-13T10:00:00Z",
  }),
  make("p1kth0f3", {
    ...sale(null, "OFFICE"), title: "Corner office in Kothrud", price: 15000000, carpetAreaSqft: 2100, furnishing: "FULLY_FURNISHED",
    citySlug: "pune", localitySlug: "pune-kothrud", addressVisibility: "PUBLIC", addressLine: "Karve Road, Kothrud",
    ownerKey: "agent", publishedAt: "2026-12-12T10:00:00Z",
  }),
  make("p1kth0a1", {
    ...sale(2), title: "2 BHK near Kothrud depot", price: 8500000,
    citySlug: "pune", localitySlug: "pune-kothrud", addressLine: "Paud Road, Kothrud", ownerKey: "owner", publishedAt: "2026-12-11T10:00:00Z",
  }),
  make("p1bnr0a2", {
    ...sale(3), title: "3 BHK with two balconies in Baner", price: 13500000,
    citySlug: "pune", localitySlug: "pune-baner", addressLine: "Sus Road, Baner", ownerKey: "owner", publishedAt: "2026-12-10T10:00:00Z",
  }),
  make("p1bnr0a3", {
    ...sale(2), title: "2 BHK in a new project in Baner", price: 9900000, possessionStatus: "UNDER_CONSTRUCTION",
    reraId: "P52100012345", citySlug: "pune", localitySlug: "pune-baner", addressVisibility: "PUBLIC", addressLine: "Balewadi Phata, Baner",
    ownerKey: "agent", publishedAt: "2026-12-09T10:00:00Z",
  }),
  make("p1bnr0a4", {
    ...rent(2), title: "2 BHK for rent near Baner hill", price: 28000,
    citySlug: "pune", localitySlug: "pune-baner", addressLine: "Baner Hill Road", ownerKey: "owner2", publishedAt: "2026-12-08T10:00:00Z",
  }),

  // -- one or two in each other launch city --
  make("h1gch0a1", {
    ...rent(2), title: "2 BHK near the financial district", price: 35000,
    citySlug: "hyderabad", localitySlug: "hyderabad-gachibowli", addressLine: "Nanakramguda, Gachibowli", ownerKey: "owner", publishedAt: "2026-12-12T11:00:00Z",
  }),
  make("h1gch0a2", {
    ...sale(4, "VILLA"), title: "4 BHK villa in Gachibowli", price: 42000000,
    citySlug: "hyderabad", localitySlug: "hyderabad-gachibowli", addressVisibility: "PUBLIC", addressLine: "Villa 3, Gachibowli",
    ownerKey: "agent", publishedAt: "2026-12-11T11:00:00Z",
  }),
  make("c1adr0a1", {
    ...rent(2), title: "2 BHK near Adyar river", price: 32000,
    citySlug: "chennai", localitySlug: "chennai-adyar", addressLine: "Gandhi Nagar, Adyar", ownerKey: "owner", publishedAt: "2026-12-10T11:00:00Z",
  }),
  make("d1hkh0a1", {
    ...rent(3), title: "3 BHK builder floor in Hauz Khas", price: 85000,
    citySlug: "delhi", localitySlug: "delhi-hauz-khas", addressLine: "Hauz Khas Enclave", ownerKey: "owner2", publishedAt: "2026-12-09T11:00:00Z",
  }),
  make("g1d1f0a1", {
    ...rent(3), title: "3 BHK in DLF Phase 3", price: 72000,
    citySlug: "gurugram", localitySlug: "gurugram-dlf-phase-3", addressVisibility: "PUBLIC", addressLine: "U Block, DLF Phase 3",
    ownerKey: "agent", publishedAt: "2026-12-08T11:00:00Z",
  }),
  make("n1s62a01", {
    ...rent(2), title: "2 BHK near Sector 62 metro", price: 24000,
    citySlug: "noida", localitySlug: "noida-sector-62", addressLine: "Sector 62", ownerKey: "owner", publishedAt: "2026-12-07T11:00:00Z",
  }),
  // -- Hyderabad: more than one page of results (24 more live listings) --
  ...hyderabadPage(),
];

/**
 * 24 live Hyderabad listings across Gachibowli, Madhapur and Kondapur, so a
 * city search has more than one page (size 20; UAT-009) and every locality is
 * indexable. Mostly owner2's rentals, a few sales and agent listings; refs
 * `h2gcb001`…, `h2mdp001`…, `h2kdp001`….
 */
function hyderabadPage() {
  const places = [
    ["gachibowli", "gcb", "near the financial district"],
    ["madhapur", "mdp", "close to Hitech City"],
    ["kondapur", "kdp", "off Kondapur main road"],
  ];
  const kinds = [
    [rent(1), "1 BHK", 18000],
    [rent(2), "2 BHK", 28000],
    [rent(3), "3 BHK", 42000],
    [sale(2), "2 BHK", 7800000],
    [rent(2), "2 BHK", 31000],
    [rent(1), "1 BHK", 21000],
    [rent(3, "INDEPENDENT_HOUSE"), "3 BHK house", 52000],
    [sale(3), "3 BHK", 12500000],
  ];
  return Array.from({ length: 24 }, (_, i) => {
    const [locality, code, near] = places[i % 3];
    const [type, label, base] = kinds[i % kinds.length];
    const n = Math.floor(i / 3) + 1;
    const day = String(6 - Math.floor(i / 6)).padStart(2, "0");
    const hour = String(23 - (i % 6) * 2).padStart(2, "0");
    return make(`h2${code}00${n}`, {
      ...type,
      title: `${label} ${near}, ${["east facing", "with covered parking", "on a high floor", "with a balcony", "near the metro", "in a gated society", "with power backup", "newly painted"][n - 1]}`,
      price: base + (i % 4) * (type.listingType === "SALE" ? 250000 : 1500),
      citySlug: "hyderabad",
      localitySlug: `hyderabad-${locality}`,
      addressLine: `Plot ${10 + i}, ${locality === "gachibowli" ? "Gachibowli" : locality === "madhapur" ? "Madhapur" : "Kondapur"}`,
      ownerKey: i === 2 ? "owner-unverified" : i % 5 === 4 ? "agent" : "owner2", // i 2 = h2kdp001 (DEC-64), within the first 30 search results
      publishedAt: `2026-12-${day}T${hour}:00:00Z`,
      viewCount: 3 + ((i * 7) % 40),
    });
  });
}

/**
 * Named fixtures so specs and other lanes refer to a state, not a ref.
 * Printed by `GET /__fixtures`.
 */
export const NAMED = {
  liveSaleHouse: "k7m2x9qa",
  liveRentOwnerPrivate: "b1r2k0a1",
  scriptTitle: "b1r2k0a2",
  liveRentAgentPublic: "b1r2k0a3",
  enquiryOnly: "b1r2k0a6",
  projectRera: "b1w5f1a3",
  office: "b1n0ff1a",
  shop: "b1n5h0p1",
  plot: "b1w5f1a1",
  studio: "b1w5f1a2",
  noLocality: "b1c00a01",
  thinLocalityListing: "b1h3bba1",
  goneRented: "g0ne0001",
  goneSold: "g0ne0002",
  goneExpired: "g0ne0003",
  goneTakedown: "g0ne0004",
  neverPublished: "dr4ft001",
  pendingReview: "pend0001",
  takeoverCityListing: "m1b4ndr1",
  /** Live, owned by a seller whose phone is not verified: reveal is 403 seller_enquiries_only (DEC-64, UAT-239). */
  unverifiedSeller: "h2kdp001",
};
