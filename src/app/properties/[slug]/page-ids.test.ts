import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * The listing page leaves `id="contact"` to fe2's ContactCard: the mobile bar
 * observes that element, and a second element with the id is an axe
 * `duplicate-id` failure (fe2 request, wave 3).
 */
describe("listing page ids", () => {
  it("never sets the contact card's id itself", () => {
    const page = readFileSync(join(process.cwd(), "src/app/properties/[slug]/page.tsx"), "utf8");
    expect(page).not.toMatch(/id=["{][^>]*contact/);
    const card = readFileSync(join(process.cwd(), "src/components/contact/contact-card.tsx"), "utf8");
    expect(card).toMatch(/id=\{?["A-Z_]*contact|id=\{CONTACT_CARD_ID\}/i);
  });
});
