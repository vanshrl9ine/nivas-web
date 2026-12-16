import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  identify,
  isKnownEvent,
  listingParams,
  pageView,
  pendingOrders,
  planItem,
  promotionParams,
  resetIdentity,
  searchParams,
  track,
  untrackedPath,
} from "@/lib/analytics";
import { CONVERSION_EVENTS, EVENT_NAMES, type EventName } from "@/lib/analytics/events";
import {
  isValidName,
  MAX_EVENT_NAME_LENGTH,
  MAX_PARAM_VALUE_LENGTH,
  MAX_PARAMS_PER_EVENT,
  sanitizeParams,
} from "@/lib/analytics/limits";
import type { UserResponse } from "@/lib/api/types";
import { isNewAccount } from "@/lib/auth-context";

function fakeWindow() {
  const store = new Map<string, string>();
  const gtag = vi.fn();
  vi.stubGlobal("window", {
    gtag,
    location: { origin: "https://nivas.test" },
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    },
  });
  vi.stubGlobal("document", { title: "Nivas" });
  return gtag;
}

const user: UserResponse = {
  id: "7b0c1c9e-0000-4000-8000-000000000001",
  email: "someone@example.com",
  fullName: "Someone",
  phone: "+919800000000",
  role: "OWNER",
  emailVerified: true,
  phoneVerified: true,
  createdAt: "2026-01-01T00:00:00Z",
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the event catalogue", () => {
  it("names every event in GA4's snake_case, within 40 characters", () => {
    for (const name of EVENT_NAMES) {
      expect(isValidName(name, MAX_EVENT_NAME_LENGTH), name).toBe(true);
    }
  });

  it("lists each event once", () => {
    expect(new Set(EVENT_NAMES).size).toBe(EVENT_NAMES.length);
  });

  it("has every event the launch contracts name (backlog §3.21)", () => {
    const launchEvents = [
      "contact_reveal",
      "generate_lead",
      "view_promotion",
      "select_promotion",
      "view_item_list",
      "select_item",
      "report_listing",
      "share",
      "otp_requested",
      "otp_failed",
      "otp_verified",
      "not_found_view",
      "filter_applied",
      "saved_search_created",
      "alert_unsubscribed",
      "empty_state_action",
      "faq_expanded",
      "photo_upload_completed",
      "photo_upload_failed",
      "post_listing_submitted",
      "post_listing_start",
      "publish_check_blocked",
      "publish_check_warned",
      "begin_checkout",
      "payment_failed",
      "payment_retry",
      "boost_moved",
      "placement_report_viewed",
      "placement_report_exported",
      "profile_updated",
      "account_deleted",
      "password_changed",
      "billing_details_saved",
      "safety_link_clicked",
      "web_vitals",
      "page_view",
      "search",
    ];
    for (const name of launchEvents) {
      expect(isKnownEvent(name), name).toBe(true);
    }
  });

  it("marks the web's conversions as catalogue events", () => {
    const webConversions = CONVERSION_EVENTS.filter((name) => name !== "listing_published");
    for (const name of webConversions) expect(isKnownEvent(name), name).toBe(true);
    // Sent by listing-service only; the web must never send it too.
    expect(isKnownEvent("listing_published")).toBe(false);
  });

  it("knows nothing outside the catalogue", () => {
    expect(isKnownEvent("made_up_event")).toBe(false);
    expect(isKnownEvent("Login")).toBe(false);
  });
});

describe("personal data guard", () => {
  it("drops params named for personal data or secrets", () => {
    const { params, dropped } = sanitizeParams({
      phone: "x",
      email: "x",
      seeker_email: "x",
      full_name: "x",
      message: "x",
      details: "x",
      promotion_token: "x",
      address_line: "x",
      listing_id: "p1",
    });
    expect(params).toEqual({ listing_id: "p1" });
    expect(dropped).toHaveLength(8);
  });

  it("keeps flags and enums whose names merely mention phone or address", () => {
    const { params } = sanitizeParams({ phone_verified: true, address_visibility: "private" });
    expect(params).toEqual({ phone_verified: true, address_visibility: "private" });
  });

  it.each([
    "call me on 9876543210",
    "+91 98765 43210",
    "+919876543210",
    "098765-43210",
    "(080) 4123 4567",
    "someone@example.com",
  ])("drops a value that looks like a phone number or email: %s", (value) => {
    const { params, dropped } = sanitizeParams({ search_term: value, listing_type: "RENT" });
    expect(params).toEqual({ listing_type: "RENT" });
    expect(dropped).toEqual(["search_term"]);
  });

  it("drops a phone number sent as a number, but not a price", () => {
    expect(sanitizeParams({ value: 9876543210 }).params).toEqual({});
    expect(sanitizeParams({ value: 919876543210 }).params).toEqual({});
    expect(sanitizeParams({ price: 15400000 }).params).toEqual({ price: 15400000 });
  });

  it("keeps opaque ids, which are long digit runs by nature", () => {
    const params = {
      listing_id: "12345678-1234-4abc-8def-123456789012",
      metric_id: "v5-1700000000000-1234567890123",
      search_term: "2 bhk koramangala 560034",
    };
    expect(sanitizeParams(params).params).toEqual(params);
  });

  it("still drops an email address in an id param", () => {
    expect(sanitizeParams({ item_id: "someone@example.com" }).params).toEqual({});
  });

  it("cleans personal data out of ecommerce items too", () => {
    const { params } = sanitizeParams({
      items: [{ item_id: "a", item_name: "Call 9876543210", phone: "x", index: 0 }],
    });
    expect(params.items).toEqual([{ item_id: "a", index: 0 }]);
  });
});

describe("sanitizeParams", () => {
  it("drops empty values and keeps falsy ones that mean something", () => {
    const { params } = sanitizeParams({
      a: undefined,
      b: null,
      c: "  ",
      d: 0,
      e: false,
      f: Number.NaN,
    });
    expect(params).toEqual({ d: 0, e: false });
  });

  it("clamps long strings to GA's 100-character limit", () => {
    const { params } = sanitizeParams({ search_term: "x".repeat(250) });
    expect((params.search_term as string).length).toBe(MAX_PARAM_VALUE_LENGTH);
  });

  it("refuses keys GA would reject, and says which", () => {
    const { params, dropped } = sanitizeParams({ okay: 1, BadKey: 2, ga_reserved: 3 });
    expect(params).toEqual({ okay: 1 });
    expect(dropped.sort()).toEqual(["BadKey", "ga_reserved"]);
  });

  it("keeps at most 25 params", () => {
    const many = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`p${i}`, i]));
    const { params, dropped } = sanitizeParams(many);
    expect(Object.keys(params)).toHaveLength(MAX_PARAMS_PER_EVENT);
    expect(dropped).toHaveLength(5);
  });

  it("keeps ecommerce items, cleaned", () => {
    const { params } = sanitizeParams({
      items: [{ item_id: "LISTING_5", price: 999, item_variant: null }],
    });
    expect(params.items).toEqual([{ item_id: "LISTING_5", price: 999 }]);
  });
});

describe("track", () => {
  beforeEach(() => vi.unstubAllGlobals());

  it("sends a GA4 event with sanitized params", () => {
    const gtag = fakeWindow();
    track("login", { method: "email" });
    expect(gtag).toHaveBeenCalledWith("event", "login", { method: "email" });
  });

  it("does nothing, and does not throw, on the server", () => {
    expect(() => track("logout", {})).not.toThrow();
  });

  it("does nothing when GA was never loaded", () => {
    vi.stubGlobal("window", {});
    expect(() => track("logout", {})).not.toThrow();
  });

  it("refuses an event that is not in the catalogue", () => {
    const gtag = fakeWindow();
    track("made_up_event" as EventName, {} as never);
    expect(gtag).not.toHaveBeenCalled();
  });

  it("never sends a phone number typed into a search, whatever the event", () => {
    const gtag = fakeWindow();
    track("search", searchParams({ q: "9876543210 ravi@example.com" }, 0, 0));
    const sent = JSON.stringify(gtag.mock.calls);
    expect(sent).not.toContain("9876543210");
    expect(sent).not.toContain("ravi");
    expect(gtag).toHaveBeenCalledWith(
      "event",
      "search",
      expect.objectContaining({ has_search_term: true }),
    );
  });

  it("sends a contact reveal without the number", () => {
    const gtag = fakeWindow();
    track("contact_reveal", { listing_id: "p1", cta_location: "sticky_bar", promotion: true });
    expect(gtag).toHaveBeenCalledWith("event", "contact_reveal", {
      listing_id: "p1",
      cta_location: "sticky_bar",
      promotion: true,
    });
  });
});

describe("pageView", () => {
  function sentPageView(gtag: ReturnType<typeof vi.fn>): Record<string, unknown> {
    const call = gtag.mock.calls.find((args) => args[0] === "event" && args[1] === "page_view");
    return call?.[2] as Record<string, unknown>;
  }

  it.each([
    ["/alerts/unsubscribe?t=v1.abc.def", "/alerts/unsubscribe"],
    ["/reset-password?token=x", "/reset-password"],
    ["/search?q=9876543210&city=pune", "/search"],
    ["/login?next=%2Fdashboard", "/login"],
    ["/verify-email?token=v1.zzz#frag", "/verify-email"],
    ["/r/v1.secret.token", "/r/:token"],
  ])("sends %s to GA as %s", (input, expected) => {
    const gtag = fakeWindow();
    pageView(input);
    const sent = JSON.stringify(gtag.mock.calls);
    expect(sentPageView(gtag).page_path).toBe(expected);
    expect(sentPageView(gtag).page_location).toBe(`https://nivas.test${expected}`);
    expect(sent).not.toMatch(/v1\.|token=|t=|q=|next=|secret/);
    expect(sent).not.toMatch(/\d{6,}/);
  });

  it("keeps campaign tags and the page number", () => {
    const gtag = fakeWindow();
    pageView("/rent/flats-in-pune?utm_source=email&page=2&sort=PRICE_ASC");
    expect(sentPageView(gtag).page_path).toBe("/rent/flats-in-pune?utm_source=email&page=2");
  });

  it("sets the safe location and referrer for every later event on the page", () => {
    const gtag = fakeWindow();
    vi.stubGlobal("document", {
      title: "Reset",
      referrer: "https://nivas.test/reset-password?token=abc",
    });
    pageView("/login?next=x");
    expect(gtag).toHaveBeenCalledWith("set", {
      page_location: "https://nivas.test/login",
      page_title: "Reset",
      page_referrer: "https://nivas.test/reset-password",
    });
  });

  it("replaces a title the guard refuses instead of leaving GA to read it", () => {
    const gtag = fakeWindow();
    vi.stubGlobal("document", { title: "Call 98765 43210 now", referrer: "" });
    pageView("/properties/x-k7m2x9qa");
    expect(sentPageView(gtag).page_title).toBe("Nivas");
  });

  it("types the page from its path when the caller does not", () => {
    const gtag = fakeWindow();
    pageView("/buy/3-bhk-villas-in-whitefield-bengaluru-by-owner");
    expect(sentPageView(gtag)).toMatchObject({
      page_type: "landing",
      landing_template: "buy_bhk_villas_by_owner",
    });
  });

  it("adds the page template to the page view", () => {
    const gtag = fakeWindow();
    pageView("/rent/flats-in-pune", { page_type: "landing", landing_template: "by_owner" });
    expect(gtag).toHaveBeenCalledWith(
      "event",
      "page_view",
      expect.objectContaining({
        page_path: "/rent/flats-in-pune",
        page_type: "landing",
        landing_template: "by_owner",
      }),
    );
  });
});

describe("identify", () => {
  it("sends the opaque account id and role, never contact details", () => {
    const gtag = fakeWindow();
    identify(user, "phone_otp");

    const sent = JSON.stringify(gtag.mock.calls);
    expect(sent).toContain(user.id);
    expect(sent).toContain('"user_role":"owner"');
    expect(sent).toContain('"sign_in_method":"phone_otp"');
    expect(sent).not.toContain("someone@example.com");
    expect(sent).not.toContain("9800000000");
  });

  it("clears the id on sign-out", () => {
    const gtag = fakeWindow();
    resetIdentity();
    expect(gtag).toHaveBeenCalledWith("config", expect.any(String), {
      user_id: null,
      send_page_view: false,
    });
  });
});

describe("builders", () => {
  it("reads listing params from a search result", () => {
    expect(
      listingParams({
        id: "p1",
        listingType: "RENT",
        propertyType: "APARTMENT",
        city: "Bengaluru",
        localityName: "Koramangala",
        bedrooms: 2,
        price: 42000,
        verified: true,
      }),
    ).toEqual({
      listing_id: "p1",
      listing_type: "RENT",
      property_type: "APARTMENT",
      city: "Bengaluru",
      locality: "Koramangala",
      bedrooms: 2,
      price: 42000,
    });
    // No listing is "verified" any more (DEC-05), so no such param (W1-FE2-8).
    expect(listingParams({ id: "p1", verified: true })).not.toHaveProperty("is_verified");
  });

  it("reads the locality from a listing detail", () => {
    expect(listingParams({ id: "p1", locality: { name: "Indiranagar" } }).locality).toBe(
      "Indiranagar",
    );
  });

  it("describes a search without the page number", () => {
    expect(
      searchParams(
        { q: " koramangala ", listingType: "RENT", bedrooms: [3, 2], sort: "PRICE_ASC", page: 2 },
        2,
        17,
      ),
    ).toEqual({
      has_search_term: true,
      listing_type: "RENT",
      city: undefined,
      bedrooms: "2,3",
      min_price: undefined,
      max_price: undefined,
      sort: "price_asc",
      near_me: false,
      filter_count: 2,
      result_count: 17,
    });
  });

  it("says whether the search was owner-only (F-19)", () => {
    expect(searchParams({ sellerType: "OWNER" }, 1, 14).seller_type).toBe("owner");
    expect(searchParams({ sellerType: "AGENT" }, 1, 3).seller_type).toBe("agent");
    expect(searchParams({}, 0, 30).seller_type).toBeUndefined();
  });

  it("makes a plan into an ecommerce item", () => {
    expect(
      planItem({ code: "LISTING_5", name: "Listing pack", packageType: "LISTING" }, 999),
    ).toEqual({
      item_id: "LISTING_5",
      item_name: "Listing pack",
      item_category: "listing",
      price: 999,
      quantity: 1,
    });
  });
});

describe("pendingOrders", () => {
  it("reports each checked-out order exactly once", () => {
    fakeWindow();
    pendingOrders.remember("order-1");
    expect(pendingOrders.take("order-1")).toBe(true);
    expect(pendingOrders.take("order-1")).toBe(false);
  });

  it("never reports an order this browser did not start", () => {
    fakeWindow();
    expect(pendingOrders.take("someone-elses")).toBe(false);
  });
});

describe("isNewAccount", () => {
  const now = Date.parse("2026-12-16T12:00:00Z");

  it("treats an account made a moment ago as a sign-up", () => {
    expect(isNewAccount({ ...user, createdAt: "2026-12-16T11:59:30Z" }, now)).toBe(true);
  });

  it("treats an older account as a sign-in", () => {
    expect(isNewAccount({ ...user, createdAt: "2026-12-16T11:50:00Z" }, now)).toBe(false);
  });

  it("treats an unknown creation time as a sign-in", () => {
    expect(isNewAccount({ ...user, createdAt: null }, now)).toBe(false);
  });
});

describe("promotionParams", () => {
  const listing = (id: string) => ({
    id,
    title: `Home ${id}`,
    propertyType: "APARTMENT",
    price: 1000,
  });

  it("names the slot the takeover was sold as", () => {
    const params = promotionParams(
      { id: "takeover", title: "Featured in Mumbai", listings: [listing("a")] },
      "Mumbai",
    );
    expect(params).toMatchObject({
      promotion_id: "city_home_hero",
      promotion_name: "Featured in Mumbai",
      creative_slot: "takeover",
      location_id: "mumbai",
    });
    expect(params.items).toEqual([
      {
        item_id: "a",
        item_category: "apartment",
        location_id: "mumbai",
        price: 1000,
        index: 0,
      },
    ]);
  });

  it("numbers featured listings in the order they were shown", () => {
    const params = promotionParams(
      { id: "featured", title: "Promoted in Pune", listings: [listing("a"), listing("b")] },
      "pune",
    );
    expect(params.promotion_id).toBe("city_home_featured");
    expect(params.items.map((item) => [item.item_id, item.index])).toEqual([
      ["a", 0],
      ["b", 1],
    ]);
  });

  it("is accepted by track without losing fields", () => {
    const gtag = fakeWindow();
    track(
      "view_promotion",
      promotionParams({ id: "hero", title: "Promoted", listings: [listing("a")] }, "Delhi"),
    );
    expect(gtag).toHaveBeenCalledWith(
      "event",
      "view_promotion",
      expect.objectContaining({ promotion_id: "city_home_hero", creative_slot: "hero" }),
    );
  });
});

describe("untracked pages (F-25)", () => {
  it("sends nothing from the admin console", () => {
    const gtag = fakeWindow();
    (window as unknown as { location: { pathname: string } }).location.pathname = "/admin";
    track("search", { search_term: "x" } as never);
    pageView("/admin?queue=REPORTS");
    expect(gtag).not.toHaveBeenCalled();
  });

  it("matches /admin and below only", () => {
    expect(untrackedPath("/admin")).toBe(true);
    expect(untrackedPath("/admin/listings/1")).toBe(true);
    expect(untrackedPath("/administer")).toBe(false);
    expect(untrackedPath("/dashboard")).toBe(false);
  });
});
