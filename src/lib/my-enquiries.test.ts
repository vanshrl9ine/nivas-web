import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { MyEnquiriesList } from "@/components/enquiries/my-enquiries";
import type { MyEnquiry } from "@/lib/api/types";

import { NO_LONGER_LISTED, displayPhone, enquiryRow, enquiryRows } from "./my-enquiries";

function enquiry(changes: Partial<MyEnquiry> = {}): MyEnquiry {
  return {
    id: "e1",
    type: "ENQUIRY",
    createdAt: "2026-12-10T09:00:00Z",
    message: "Is it still available?",
    listing: {
      id: "l1",
      ref: "b1r2k0a1",
      slug: "2-bhk-flat-for-rent-in-koramangala",
      title: "2 BHK in Koramangala",
      live: true,
      city: "Bengaluru",
      localityName: "Koramangala",
      price: 41000,
      coverImageUrl: "http://localhost:9102/__img/b1r2k0a1/1.jpg",
    },
    revealedPhone: null,
    ...changes,
  };
}

describe("enquiryRow", () => {
  it("links a live listing by its canonical path", () => {
    const row = enquiryRow(enquiry());
    expect(row.href).toBe("/properties/2-bhk-flat-for-rent-in-koramangala-b1r2k0a1");
    expect(row.kind).toBe("Enquiry sent");
    expect(row.place).toBe("Koramangala, Bengaluru");
    expect(row.phone).toBeNull();
  });

  it("names a closed listing without a link or its photo", () => {
    const closed = enquiry();
    closed.listing = { ...closed.listing!, live: false };
    const row = enquiryRow(closed);
    expect(row.href).toBeNull();
    expect(row.image).toBeNull();
    expect(row.title).toBe("2 BHK in Koramangala");
  });

  it("copes with a listing that is gone altogether", () => {
    const row = enquiryRow(enquiry({ listing: null }));
    expect(row.href).toBeNull();
    expect(row.place).toBeNull();
    expect(row.price).toBeNull();
  });

  it("shows a reveal as 'Phone viewed' with the number", () => {
    const row = enquiryRow(
      enquiry({ type: "CONTACT_REVEAL", message: null, revealedPhone: "+919845012345" }),
    );
    expect(row.kind).toBe("Phone viewed");
    expect(row.phone).toBe("+919845012345");
    expect(displayPhone(row.phone!)).toBe("+91 98450 12345");
  });

  it("scrubs contact details out of the seller's title", () => {
    const withPhone = enquiry();
    withPhone.listing = { ...withPhone.listing!, title: "2 BHK call 98765 43210 or a@b.com" };
    const title = enquiryRow(withPhone).title;
    expect(title).not.toMatch(/98765|43210|@/);
    expect(title).toContain("2 BHK");
  });

  it("never shows a number on a plain enquiry", () => {
    expect(enquiryRow(enquiry({ revealedPhone: "+919845012345" })).phone).toBeNull();
  });

  it("orders newest first", () => {
    const rows = enquiryRows([
      enquiry({ id: "old", createdAt: "2026-12-01T09:00:00Z" }),
      enquiry({ id: "new", createdAt: "2026-12-12T09:00:00Z" }),
    ]);
    expect(rows.map((row) => row.id)).toEqual(["new", "old"]);
  });
});

describe("MyEnquiriesList", () => {
  const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

  it("shows the empty state with a search link for a fresh account", () => {
    const markup = renderToStaticMarkup(createElement(MyEnquiriesList, { rows: [] }));
    expect(text(markup)).toContain("No enquiries yet");
    expect(markup).toContain('href="/search"');
  });

  it("offers 'Enquire again' only for live listings and marks closed ones", () => {
    const closed = enquiry({ id: "e2" });
    closed.listing = { ...closed.listing!, live: false, title: "Sold flat" };
    const markup = renderToStaticMarkup(
      createElement(MyEnquiriesList, {
        rows: enquiryRows([
          enquiry(),
          closed,
          enquiry({ id: "e3", type: "CONTACT_REVEAL", revealedPhone: "+919845012345" }),
        ]),
      }),
    );
    expect(markup.match(/Enquire again/g)).toHaveLength(2);
    expect(text(markup)).toContain(NO_LONGER_LISTED);
    expect(markup).not.toMatch(/<a[^>]*>Sold flat<\/a>/);
    // The call button opens tel: on click; no anchor carries the number (W2-GATE-6).
    expect(text(markup)).toContain("+91 98450 12345");
    expect(markup).toMatch(/<button[^>]*>[\s\S]*\+91 98450 12345/);
    expect(markup).not.toMatch(/href="[^"]*(tel:|wa\.me|\d{10})/);
    expect(text(markup)).toContain("Phone viewed");
  });
});
