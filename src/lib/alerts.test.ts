import { describe, expect, it } from "vitest";

import { channelsOf, describeAlerts, frequencyOf, SAVED_SEARCH_FREQUENCIES } from "./alerts";

describe("alert settings (FE2-15)", () => {
  it("offers Instant, Daily, Weekly and Off", () => {
    expect([...SAVED_SEARCH_FREQUENCIES]).toEqual(["INSTANT", "DAILY", "WEEKLY", "OFF"]);
  });

  it("reads the older NONE, and anything unknown, as Off", () => {
    expect(frequencyOf("NONE")).toBe("OFF");
    expect(frequencyOf("HOURLY")).toBe("OFF");
    expect(frequencyOf(undefined)).toBe("OFF");
    expect(frequencyOf("WEEKLY")).toBe("WEEKLY");
  });

  it("has both channels on unless the API says otherwise", () => {
    expect(channelsOf({})).toEqual({ email: true, inApp: true });
    expect(channelsOf({ channels: { email: false, inApp: true } })).toEqual({
      email: false,
      inApp: true,
    });
  });

  it("says what was saved", () => {
    expect(describeAlerts("DAILY", { email: true, inApp: true })).toBe(
      "Daily alerts by email and in the app",
    );
    expect(describeAlerts("INSTANT", { email: false, inApp: true })).toBe(
      "Instant alerts in the app",
    );
    expect(describeAlerts("OFF", { email: true, inApp: true })).toBe("Alerts off");
    expect(describeAlerts("WEEKLY", { email: false, inApp: false })).toBe("Alerts off");
  });
});
