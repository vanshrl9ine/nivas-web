import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

let pathname = "/notifications";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

import type { NotificationItem, NotificationPromotion } from "@/lib/api/types";
import { alertPromotionItem, slugFacts } from "@/lib/placements/alert";
import { promotedGaParams } from "@/lib/placements/tracking";
import { PromotedSlot } from "@/components/promoted/promoted-slot";

import { NotificationList } from "./notification-list";

const promotion: NotificationPromotion = {
  surface: "ALERT_EMAIL",
  creativeSlot: "alert_inapp_1",
  impressionToken: "v1.inapp.sig",
  placementId: "pl-9",
  listing: {
    id: "19574e64-c30e-413e-8464-0b9e785fc5af",
    ref: "b1r2k0a1",
    slug: "2-bhk-apartment-for-rent-in-koramangala-bengaluru",
    title: "2 BHK near Sony Signal",
    price: 42000,
    bedrooms: 2,
    localityName: "Koramangala",
    city: "Bengaluru",
    coverImageUrl: null,
  },
};

const alert: NotificationItem = {
  id: "n1",
  template: "saved_search.alert",
  title: "3 new homes for 2 BHK in Koramangala",
  body: "New matches for your saved search.",
  link: "/saved-searches",
  createdAt: "2026-12-16T09:00:00Z",
  readAt: null,
  promotion,
};

beforeEach(() => {
  pathname = "/notifications";
});

describe("the in-app alert sponsor (FE2-07)", () => {
  it("is counted as ALERT_EMAIL in slot alert_inapp_1 with the in-app token", () => {
    const item = alertPromotionItem(promotion);
    expect(item?.impressionToken).toBe("v1.inapp.sig");
    const params = promotedGaParams(item!, 1);
    expect(params.promotion_id).toBe("ALERT_EMAIL");
    expect(params.creative_slot).toBe("alert_inapp_1");
    expect(params.location_id).toBe("bengaluru");
    expect(params.items[0]).toMatchObject({
      item_id: promotion.listing.id,
      item_category: "apartment",
      index: 0,
    });
    expect(JSON.stringify(params)).not.toMatch(/@|\+91/);
  });

  it("reads rent or sale and the type from the slug", () => {
    expect(slugFacts("3-bhk-independent-house-for-sale-in-hsr-layout-bengaluru")).toEqual({
      listingType: "SALE",
      propertyType: "INDEPENDENT_HOUSE",
    });
    expect(slugFacts("odd")).toEqual({ listingType: null, propertyType: null });
  });

  it("drops an incomplete block", () => {
    expect(alertPromotionItem(null)).toBeNull();
    expect(alertPromotionItem({ ...promotion, impressionToken: "" })).toBeNull();
  });

  it("is labelled Promoted under the alert on /notifications", () => {
    const markup = renderToStaticMarkup(
      createElement(NotificationList, {
        items: [alert],
        loading: false,
        onChanged: () => {},
        showSponsored: true,
      }),
    );
    expect(markup).toContain(">Promoted<");
    expect(markup).toContain('data-promoted-slot="alert_inapp_1"');
    expect(markup).toContain(
      'href="/properties/2-bhk-apartment-for-rent-in-koramangala-bengaluru-b1r2k0a1"',
    );
    expect(markup).toContain("₹42,000/mo");
  });

  it("is never shown in the header popover or on other private pages", () => {
    const popover = renderToStaticMarkup(
      createElement(NotificationList, { items: [alert], loading: false, onChanged: () => {} }),
    );
    expect(popover).not.toContain("Promoted");
    for (const path of [
      "/dashboard",
      "/account",
      "/shortlist",
      "/saved-searches",
      "/admin",
      "/login",
    ]) {
      pathname = path;
      const markup = renderToStaticMarkup(
        createElement(PromotedSlot, {
          item: alertPromotionItem(promotion)!,
          position: 1,
          listName: "alert_inapp",
          variant: "alert",
        }),
      );
      expect(markup).toBe("");
    }
  });
});
