import { describe, expect, it } from "vitest";

import { cityHubDescription, cityHubTitle, joinNames, landingLinkLabel } from "./hub-text";

describe("hub text", () => {
  it("joins names in plain English", () => {
    expect(joinNames([])).toBe("");
    expect(joinNames(["Powai"])).toBe("Powai");
    expect(joinNames(["Andheri West", "Bandra West", "Powai"])).toBe("Andheri West, Bandra West and Powai");
  });

  it("titles a city hub per §3.2", () => {
    expect(cityHubTitle("Mumbai")).toBe("Property in Mumbai: flats and houses for rent and sale");
  });

  it("describes a city hub from counts and the top three localities", () => {
    expect(cityHubDescription("Mumbai", 1234, ["Andheri West", "Bandra West", "Powai", "Worli"])).toBe(
      "1,234 homes for rent and sale in Mumbai. Browse Andheri West, Bandra West and Powai and more, from owners and agents.",
    );
    expect(cityHubDescription("Goa", 1, [])).toBe("1 home for rent and sale in Goa. Browse homes from owners and agents.");
    expect(cityHubDescription("Goa", 0, [])).toMatch(/^No homes are listed in Goa yet\./);
  });

  it("keeps descriptions within 155 characters", () => {
    const long = ["A very long locality name number one", "Another very long locality name two", "Third long locality name"];
    const text = cityHubDescription("Thiruvananthapuram", 99999, long);
    expect(text.length).toBeLessThanOrEqual(155);
    expect(text).toContain("Thiruvananthapuram");
  });

  it("labels landing links", () => {
    expect(landingLinkLabel({ listingType: "RENT", group: "properties" }, "Pune")).toBe("Property for Rent in Pune");
    expect(landingLinkLabel({ listingType: "SALE", group: "flats", bedrooms: 2 }, "Pune")).toBe("2 BHK Flats for Sale in Pune");
    expect(landingLinkLabel({ listingType: "RENT", group: "villas", bedrooms: 4 }, "Pune")).toBe("4+ BHK Villas for Rent in Pune");
  });
});
