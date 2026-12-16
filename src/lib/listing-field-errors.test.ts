import { describe, expect, it } from "vitest";

import { fieldErrorSummary, groupFieldErrors } from "@/lib/listing-field-errors";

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

describe("fieldErrorSummary", () => {
  it("uses a readable detail as is", () => {
    expect(fieldErrorSummary("This listing is not ready to publish yet. It needs coordinates.", 2)).toBe(
      "This listing is not ready to publish yet. It needs coordinates.",
    );
  });

  it("replaces the generic one with a count", () => {
    expect(fieldErrorSummary("Request validation failed", 1)).toBe("One field needs fixing.");
    expect(fieldErrorSummary("Request validation failed", 3)).toBe("3 fields need fixing.");
  });
});
