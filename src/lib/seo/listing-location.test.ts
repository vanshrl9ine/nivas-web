import { describe, expect, it } from "vitest";

import { areaMapHref, publicAddressLine, publicCoordinates } from "./listing-location";

const base = { addressLine: "Tower B, Green Glen, HSR Layout", latitude: 12.916349, longitude: 77.650211 };

describe("listing location (F-27, FE1-17)", () => {
  it("shows the street only for a public address, without contact details", () => {
    expect(publicAddressLine({ ...base, addressVisibility: "PUBLIC" })).toBe("Tower B, Green Glen, HSR Layout");
    expect(publicAddressLine({ ...base, addressVisibility: "PRIVATE" })).toBeNull();
    expect(publicAddressLine({ ...base, addressVisibility: "PUBLIC", addressLine: "  " })).toBeNull();
    expect(publicAddressLine({ ...base, addressVisibility: "PUBLIC", addressLine: "Call 9876543210, HSR" })).not.toContain(
      "9876543210",
    );
  });

  it("rounds the pin to 2 decimals for a private address and 3 for a public one", () => {
    expect(publicCoordinates({ ...base, addressVisibility: "PRIVATE" })).toEqual({ latitude: 12.92, longitude: 77.65 });
    expect(publicCoordinates({ ...base, addressVisibility: "PUBLIC" })).toEqual({ latitude: 12.916, longitude: 77.65 });
    expect(publicCoordinates({ ...base, addressVisibility: "PRIVATE", latitude: null })).toBeNull();
  });

  it("links the area on a map from the rounded pin only", () => {
    const pin = publicCoordinates({ ...base, addressVisibility: "PRIVATE" })!;
    const href = areaMapHref(pin, false);
    expect(href).toBe("https://www.openstreetmap.org/?mlat=12.92&mlon=77.65#map=15/12.92/77.65");
    expect(href).not.toMatch(/\d+\.\d{3,}/);
  });
});
