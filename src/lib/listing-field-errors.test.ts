import { describe, expect, it } from "vitest";

import { priceWarningText } from "@/components/listing-form/price-warning-dialog";
import {
  FORM_LEVEL,
  blockedChecks,
  fieldErrorSummary,
  groupFieldErrors,
} from "@/lib/listing-field-errors";

describe("groupFieldErrors", () => {
  it("keys errors by the form's field names", () => {
    expect(
      groupFieldErrors([
        { field: "price", message: "must be above zero" },
        { field: "latitude", message: "is required to publish" },
        { field: "pincode", message: "must be a 6-digit PIN code" },
      ]),
    ).toEqual({
      price: "must be above zero",
      latitude: "is required to publish",
      pincode: "must be a 6-digit PIN code",
    });
  });

  it("puts a photo's error on that photo, and keeps the listing-level one", () => {
    expect(
      groupFieldErrors([
        { field: "images[1].url", message: "must be an http or https link" },
        { field: "images", message: "needs at least one photo" },
      ]),
    ).toEqual({ "images.1": "must be an http or https link", images: "needs at least one photo" });
  });

  it("keeps the first message for a field", () => {
    expect(
      groupFieldErrors([
        { field: "title", message: "must not be blank" },
        { field: "title", message: "size must be between 10 and 180" },
      ]),
    ).toEqual({ title: "must not be blank" });
  });
});

describe("publish checks (F-26, F-30)", () => {
  it("uses our words for the blocking checks, whatever the server says", () => {
    expect(
      groupFieldErrors([
        { field: "description", code: "contact_details_in_text", message: "Remove phone numbers" },
        {
          field: "title",
          code: "duplicate_own_listing",
          message: "You already have this listing live",
        },
        { field: "reraId", code: "project_rera_required", message: "Need RERA" },
        { field: "pincode", code: "pincode_city_mismatch", message: "This pincode is not in Pune" },
      ]),
    ).toEqual({
      description: "Contact details can't go in the description. Seekers reach you through Nivas.",
      title: "You already have this home live.",
      reraId: "Homes under construction in this state need the project's RERA registration number.",
      pincode: "This pincode is not in Pune",
    });
  });

  it("puts an error that names no field above the buttons", () => {
    expect(
      groupFieldErrors([{ field: "", code: "duplicate_own_listing", message: "dup" }]),
    ).toEqual({ [FORM_LEVEL]: "You already have this home live." });
  });

  it('puts duplicate_own_listing, sent on field "listing", above the buttons', () => {
    expect(
      groupFieldErrors([
        {
          field: "listing",
          code: "duplicate_own_listing",
          message: "You already have this home live.",
        },
      ]),
    ).toEqual({ [FORM_LEVEL]: "You already have this home live." });
  });

  it("says where the contact details are: title, description or a photo caption", () => {
    expect(
      groupFieldErrors([
        { field: "title", code: "contact_details_in_text", message: "x" },
        { field: "description", code: "contact_details_in_text", message: "x" },
        { field: "images[2].caption", code: "contact_details_in_text", message: "x" },
      ]),
    ).toEqual({
      title: "Contact details can't go in the title. Seekers reach you through Nivas.",
      description: "Contact details can't go in the description. Seekers reach you through Nivas.",
      "images.2":
        "This photo's caption has contact details. Remove the caption: seekers reach you through Nivas.",
    });
  });

  it("explains a pasted link with a query or fragment", () => {
    expect(
      groupFieldErrors([{ field: "images[0].url", code: "image_url_has_query", message: "bad" }]),
    ).toEqual({ "images.0": "Paste the link without the part after ? or #, or upload the photo." });
  });

  it("words the photo checks on save", () => {
    expect(
      groupFieldErrors([
        { field: "images[0].mediaId", code: "media_not_owned", message: "x" },
        { field: "images[1].mediaId", code: "media_not_ready", message: "x" },
        { field: "images[2].url", code: "image_host_not_allowed", message: "x" },
        { field: "images", code: "too_many_images", message: "x" },
      ]),
    ).toEqual({
      "images.0": "This photo belongs to another listing. Upload it again for this one.",
      "images.1": "This photo is still being processed. Wait a moment, then save again.",
      "images.2": "Links from that site aren't accepted. Upload the photo instead.",
      images: "A listing can have up to 20 photos. Remove some, then save again.",
    });
  });

  it("keeps the server's message for a bad RERA id (invalid_parameter)", () => {
    expect(
      groupFieldErrors([
        { field: "reraId", code: "invalid_parameter", message: "That is not a RERA number" },
      ]),
    ).toEqual({ reraId: "That is not a RERA number" });
  });

  it("names each blocking check once for analytics", () => {
    expect(
      blockedChecks([
        { code: "contact_details_in_text" },
        { code: "contact_details_in_text" },
        { code: "required" },
        {},
      ]),
    ).toEqual(["contact_details_in_text"]);
  });

  it("explains a price warning against the local median", () => {
    expect(priceWarningText(2000, "RENT", 52000)).toMatch(
      /^₹2,000\/mo is far from the ₹52,000\/mo that similar homes nearby usually ask\./,
    );
    expect(priceWarningText(2000, "RENT", null)).toMatch(/far from what similar homes/);
  });
});

describe("fieldErrorSummary", () => {
  it("uses a readable detail as is", () => {
    expect(
      fieldErrorSummary("This listing is not ready to publish yet. It needs coordinates.", 2),
    ).toBe("This listing is not ready to publish yet. It needs coordinates.");
  });

  it("replaces the generic one with a count", () => {
    expect(fieldErrorSummary("Request validation failed", 1)).toBe("One field needs fixing.");
    expect(fieldErrorSummary("Request validation failed", 3)).toBe("3 fields need fixing.");
  });
});
