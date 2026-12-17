// The mock's mutable state: a deep copy of the fixtures plus everything tests
// create, the scenario switches and the recorded requests. `reset()` puts it
// all back.
import { LISTING_FIXTURES } from "../data/listings.mjs";
import { USERS } from "../data/users.mjs";
import { ORDERS, PLACEMENTS, ALL_SURFACES } from "../data/billing.mjs";
import { uuidFrom } from "./util.mjs";

const clone = (value) => structuredClone(value);

function seedLeads(listingsByRef) {
  const L = (key, ref, fields) => ({
    id: uuidFrom(`lead:${key}`),
    propertyId: listingsByRef.get(ref).id,
    propertyTitle: listingsByRef.get(ref).title,
    name: "Sana Seeker",
    email: "seeker@nivas.demo",
    phone: "+919800000101",
    message: "Is this still available? I would like to visit this weekend.",
    status: "NEW",
    source: "ENQUIRY",
    phoneVerified: true,
    promotionToken: null,
    seekerKey: "seeker",
    createdAt: "2026-12-15T08:00:00Z",
    firstRespondedAt: null,
    followUpAt: null,
    notes: [],
    ...fields,
  });
  return [
    L("seeker-enquiry-1", "b1r2k0a1", {}),
    L("seeker-reveal-1", "b1r3h5r1", { source: "CONTACT_REVEAL", message: null, createdAt: "2026-12-14T08:00:00Z", revealedPhone: "+919800000201" }),
    L("seeker-enquiry-gone", "g0ne0001", { createdAt: "2026-12-01T08:00:00Z", status: "CONTACTED", firstRespondedAt: "2026-12-01T09:00:00Z" }),
    L("anon-enquiry-1", "b1r2k0a1", {
      name: "Vikram Rao", email: "vikram@example.test", phone: "+919800000901", seekerKey: null, phoneVerified: false,
      message: "Can I see it tomorrow evening?", createdAt: "2026-12-16T07:00:00Z",
    }),
    L("anon-enquiry-2", "k7m2x9qa", {
      name: "Meera Iyer", email: "meera@example.test", phone: "+919800000902", seekerKey: null, phoneVerified: false,
      status: "CONTACTED", createdAt: "2026-12-13T07:00:00Z", firstRespondedAt: "2026-12-13T10:00:00Z",
      followUpAt: "2026-12-17T05:00:00Z",
    }),
  ];
}

function seedSavedSearches() {
  return [
    {
      id: uuidFrom("saved:seeker-1"),
      ownerKey: "seeker",
      name: "2 BHK rent Bengaluru",
      criteria: { city: "bengaluru", listingType: "RENT", bedrooms: [2] },
      alertFrequency: "INSTANT",
      channels: { email: true, inApp: true },
      lastAlertedAt: "2026-12-15T09:00:00Z",
      createdAt: "2026-12-01T09:00:00Z",
      newMatchCount: 2,
    },
    {
      id: uuidFrom("saved:seeker-2"),
      ownerKey: "seeker",
      name: "Homes in Jaipur",
      criteria: { city: "jaipur" },
      alertFrequency: "WEEKLY",
      channels: { email: true, inApp: false },
      lastAlertedAt: null,
      createdAt: "2026-12-02T09:00:00Z",
      newMatchCount: 0,
    },
  ];
}

function seedNotifications() {
  const N = (key, userKey, fields) => ({
    id: uuidFrom(`notification:${key}`),
    userKey,
    template: "saved_search.alert",
    title: "",
    body: "",
    link: null,
    createdAt: "2026-12-16T09:00:00Z",
    readAt: null,
    promotion: null,
    ...fields,
  });
  return [
    N("seeker-alert", "seeker", {
      title: "2 new homes match \"2 BHK rent Bengaluru\"",
      body: "Spacious 2 BHK flat near Sony World signal and 1 more",
      link: "/saved-searches",
      // F-07: the alert sponsor's in-app block (ALERT_EMAIL, creative alert_inapp_1).
      promotion: { surface: "ALERT_EMAIL", creativeSlot: "alert_inapp_1", placementKey: "ae-national", listingRef: "b1r3h5r1" },
    }),
    N("seeker-receipt", "seeker", {
      template: "lead.enquiry_sent", title: "Your enquiry was sent", body: "The owner of Spacious 2 BHK flat near Sony World signal will be in touch.",
      link: "/enquiries", createdAt: "2026-12-15T08:00:00Z", readAt: "2026-12-15T09:00:00Z",
    }),
    N("owner-lead", "owner", { template: "lead.new", title: "New enquiry", body: "Someone asked about Spacious 2 BHK flat near Sony World signal", link: "/dashboard/leads" }),
    N("owner-expiring", "owner", { template: "listing.expiring", title: "A listing expires soon", body: "Quiet 2 BHK on a tree-lined street expires in 5 days", link: "/dashboard" }),
  ];
}

function defaultPreferences() {
  return {
    categories: [
      { key: "ALERTS", email: true, inApp: true, sms: null, whatsapp: false, locked: false },
      { key: "LISTING_UPDATES", email: true, inApp: true, sms: null, whatsapp: false, locked: false },
      { key: "TIPS_AND_OFFERS", email: false, inApp: true, sms: null, whatsapp: false, locked: false },
      { key: "TRANSACTIONAL", email: true, inApp: true, sms: true, whatsapp: false, locked: true },
      { key: "SECURITY", email: true, inApp: true, sms: true, whatsapp: false, locked: true },
    ],
  };
}

export function createState() {
  const state = {};

  state.reset = () => {
    state.listings = LISTING_FIXTURES.map(clone);
    state.users = USERS.map(clone);
    state.placements = PLACEMENTS.map(clone);
    state.orders = ORDERS.map(clone);
    const byRef = new Map(state.listings.map((l) => [l.ref, l]));
    state.leads = seedLeads(byRef);
    state.savedSearches = seedSavedSearches();
    state.notifications = seedNotifications();
    state.shortlist = [{ userKey: "seeker", ref: "b1r2k0a1", note: null, savedAt: "2026-12-14T10:00:00Z" },
      { userKey: "seeker", ref: "g0ne0001", note: "liked the balcony", savedAt: "2026-12-10T10:00:00Z" }];
    state.recentlyViewed = new Map();
    state.preferences = new Map();
    state.billingDetails = new Map([["agent", {
      legalName: "Mehta Homes LLP", gstin: "29ABCDE1234F1ZW", addressLine1: "12, MG Road", addressLine2: null,
      city: "Bengaluru", stateCode: "29", pincode: "560001",
    }]]);
    state.uploads = new Map();
    state.reports = [];
    state.moderation = { acknowledged: new Map(), audit: [], dismissed: new Set() };
    state.reveals = [];
    state.clicks = new Map();
    state.seen = new Set();
    state.counts = new Map();
    state.otpRequests = [];
    state.idempotency = new Map();
    state.webhookBadSignatures = new Map(); // address -> times of bad signatures in the last minute
    state.webhookEvents = new Set(); // gateway event ids already applied
    state.scenarios = {};
    state.recorded = [];
    state.liveSurfaces = [...ALL_SURFACES];
    state.defaultPreferences = defaultPreferences;
  };

  state.listingByRef = (ref) => state.listings.find((l) => l.ref === ref) ?? null;
  state.listingById = (id) => state.listings.find((l) => l.id === id) ?? null;
  /** Accepts a UUID or a ref, as the public routes do. */
  state.listingByIdOrRef = (key) => state.listingById(key) ?? state.listingByRef(key);
  state.userByKey = (key) => state.users.find((u) => u.key === key) ?? null;
  state.userById = (id) => state.users.find((u) => u.id === id) ?? null;
  state.placementById = (id) => state.placements.find((p) => p.placementId === id) ?? null;
  state.orderById = (id) => state.orders.find((o) => o.id === id) ?? null;

  /** Appends to the request/event log readable at GET /__recorded. */
  state.record = (kind, data) => {
    state.recorded.push({ kind, at: new Date().toISOString(), ...data });
    if (state.recorded.length > 5000) state.recorded.splice(0, state.recorded.length - 5000);
  };

  state.reset();
  return state;
}
