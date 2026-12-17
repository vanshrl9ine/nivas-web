import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SeoSeller } from "@/lib/api/types-seo";
import type { UserResponse } from "@/lib/api/types";

vi.mock("next/navigation", () => ({
  usePathname: () => "/properties/2-bhk-k7m2x9qa",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

let user: Partial<UserResponse> | null = null;
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ user, loading: false, updateUser: vi.fn() }),
}));

import { ContactCard, agentLine, sellerNoun } from "./contact-card";
import type { ContactListing } from "./contact-listing";

const listing: ContactListing = {
  id: "19574e64-c30e-413e-8464-0b9e785fc5af",
  ref: "k7m2x9qa",
  title: "2 BHK in Koramangala",
  status: "ACTIVE",
  listingType: "RENT",
  propertyType: "APARTMENT",
  price: 45000,
  bedrooms: 2,
  city: { slug: "bengaluru", name: "Bengaluru", state: "Karnataka" },
  locality: { slug: "bengaluru-koramangala", urlSlug: "koramangala", name: "Koramangala" },
  contactPreference: "PHONE_AND_ENQUIRY",
};

const owner: SeoSeller = {
  displayName: "Priya S.",
  type: "OWNER",
  phoneVerified: true,
  agencyName: null,
  reraNumber: null,
  reraState: null,
};

const agent: SeoSeller = {
  ...owner,
  displayName: "Rahul K.",
  type: "AGENT",
  agencyName: "Homes & Co",
};

const render = (props: { listing?: Partial<ContactListing>; seller?: SeoSeller } = {}) =>
  renderToStaticMarkup(
    createElement(ContactCard, {
      listing: { ...listing, ...props.listing },
      seller: props.seller ?? owner,
    }),
  );

const PHONE = /\d(?:[\s().-]{0,2}\d){9,}/;
const visibleText = (markup: string) =>
  markup.replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]+>/g, " ");

beforeEach(() => {
  user = null;
});

describe("ContactCard (FE2-03)", () => {
  it("shows an anonymous visitor the button and the form, and no number anywhere", () => {
    const markup = render();
    expect(markup).toContain("Show phone number");
    expect(markup).toContain("Contact the owner");
    expect(visibleText(markup)).not.toMatch(PHONE);
    expect(markup).not.toContain("tel:");
    expect(markup).not.toContain("wa.me");
  });

  it("says who is selling, and Phone verified rather than Verified", () => {
    const markup = render();
    expect(markup).toContain("Priya S.");
    expect(markup).toContain(">Owner<");
    expect(markup).toContain("Phone verified");
    expect(markup).not.toMatch(/>Verified</);
    expect(render({ seller: { ...owner, phoneVerified: false } })).not.toContain("Phone verified");
  });

  it("speaks of the agent, with the agency, on an agent's listing", () => {
    const markup = render({ seller: agent });
    expect(markup).toContain("Contact the agent");
    expect(markup).toContain(">Agent<");
    expect(markup).toContain("Homes &amp; Co");
    expect(markup).not.toContain("Contact the owner");
    expect(sellerNoun(agent)).toBe("agent");
    expect(sellerNoun(owner)).toBe("owner");
  });

  it("shows the agent's agency and RERA registration (F-30)", () => {
    const registered: SeoSeller = {
      ...agent,
      reraState: "KA",
      reraNumber: "PRM/KA/RERA/1251/309/AG/180601/001234",
    };
    expect(agentLine(registered)).toBe(
      "Agent · Homes & Co · RERA KA PRM/KA/RERA/1251/309/AG/180601/001234",
    );
    expect(render({ seller: registered })).toContain(
      "Agent · Homes &amp; Co · RERA KA PRM/KA/RERA/1251/309/AG/180601/001234",
    );
    expect(agentLine({ ...agent, agencyName: null })).toBeNull();
    expect(agentLine({ ...registered, agencyName: " " })).toBe(
      "Agent · RERA KA PRM/KA/RERA/1251/309/AG/180601/001234",
    );
    expect(agentLine(owner)).toBeNull();
  });

  it("offers only the form when the seller takes enquiries only", () => {
    const markup = render({ listing: { contactPreference: "ENQUIRY_ONLY" } });
    expect(markup).not.toContain("Show phone number");
    expect(markup).toContain("Send the owner a message");
    // and says why there is no number (F-46)
    expect(markup).toContain("data-enquiries-only");
    expect(markup).toMatch(/takes enquiries only, so their number isn(&#x27;|')t shown/);
  });

  it("hides Show phone number up front for a seller whose number isn't verified (DEC-64)", () => {
    const markup = render({ seller: { ...owner, phoneVerified: false } });
    expect(markup).not.toContain("Show phone number");
    expect(markup).toContain("data-unverified-seller");
    expect(markup).toMatch(
      /This owner hasn(&#x27;|')t verified their number yet, so it isn(&#x27;|')t shown\. Send a message below and they(&#x27;|')ll get back to you\./,
    );
    // Enquiring is what is left, and nothing asks for sign-in or a code first.
    expect(markup).toContain("Send the owner a message");
    expect(markup).not.toContain("Free for signed-in users");
    // No warning badge: only the absence of "Phone verified".
    expect(visibleText(markup)).not.toMatch(/unverified/i);
    expect(render({ seller: { ...agent, phoneVerified: false } })).toMatch(
      /This agent hasn(&#x27;|')t verified their number yet/,
    );
  });

  it("keeps the enquiries-only wording when the seller chose it, verified or not", () => {
    const markup = render({
      listing: { contactPreference: "ENQUIRY_ONLY" },
      seller: { ...owner, phoneVerified: false },
    });
    expect(markup).toContain("data-enquiries-only");
    expect(markup).not.toContain("data-unverified-seller");
  });

  it("offers no contact on a listing that is not live", () => {
    const markup = render({ listing: { status: "RENTED_OUT" as ContactListing["status"] } });
    expect(markup).toContain("This home is no longer available.");
    expect(markup).not.toContain("Show phone number");
    expect(markup).not.toContain("<form");
  });

  it("always carries the safety tip and the privacy link", () => {
    const markup = render();
    expect(markup).toContain('href="/safety"');
    expect(markup).toContain('href="/privacy"');
  });

  it("takes a 10-digit number after a fixed +91, hinted in words (PM-SEEKER-07)", () => {
    const markup = render();
    expect(markup).toContain(">+91<");
    expect(markup).toContain('placeholder="10-digit mobile number"');
    expect(markup).toContain('inputMode="numeric"');
  });

  it("prefills a signed-in visitor's details without exposing anyone else's", () => {
    user = {
      id: "u1",
      fullName: "Asha Rao",
      email: "asha@example.com",
      phone: "+919812345678",
      phoneVerified: true,
    };
    const markup = render();
    expect(markup).toContain('value="Asha Rao"');
    // Their own number, without the +91 the field already shows.
    expect(markup).toContain('value="9812345678"');
  });
});
