import type { Page } from "@playwright/test";

import { BASE_URL } from "../env";
import { createRunListing } from "../fixtures/hostile";
import { check, expect, test } from "../fixtures/test";
import { createRunAccount, dismissConsent } from "../fixtures/ui";

/**
 * Agent and project RERA details (QA2-K, F-30, DEC-82/82a): the agent line on
 * the contact card, nothing of the agent's in the JSON-LD (T-23), and the
 * project RERA id an under-construction sale in a RERA state must carry.
 * The agent and the listings are the run's own.
 */

function digits(n: number): string {
  return Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join("");
}

function letters(n: number): string {
  return Array.from({ length: n }, () => "bcdfghjklmnpqrstvwxz"[Math.floor(Math.random() * 20)]).join("");
}

/** The JSON-LD blocks of a page's HTML, as text. */
function jsonLdOf(html: string): string {
  return (html.match(/<script type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/g) ?? []).join("\n");
}

async function contactCardText(page: Page): Promise<string> {
  const card = page.locator("#contact");
  await expect(card).toBeVisible();
  return (await card.innerText()).replace(/\s+/g, " ");
}

test(...check("trust.rera.agent-line", "UAT-223 an agent's listing reads \"Agent · {Agency} · RERA {state} {number}\" on the contact card; the JSON-LD has no agency, agent name or agent RERA number", async ({ page, api, mock, request }) => {
  const agent = await createRunAccount(api, "AGENT", "rera-agent");
  const agency = `Qv${letters(6)} Realty`;
  const number = `A51900${digits(6)}`;
  await api.json("PATCH", "/auth/me/profile", { bearer: agent.token, data: { agencyName: agency, agentReraNumber: number, agentReraState: "MH" } });
  const listing = await createRunListing(api, agent.token, "agent rera line");

  await page.goto(listing.path);
  await dismissConsent(page);
  const line = `Agent · ${agency} · RERA MH ${number}`;
  expect(await contactCardText(page), "the agent line on the contact card").toContain(line);

  const html = await (await request.get(`${BASE_URL}${listing.path}`)).text();
  const ld = jsonLdOf(html);
  const problems: string[] = [];
  if (!ld) problems.push("the page has no JSON-LD");
  for (const [label, value] of [["agency", agency], ["agent RERA number", number], ["agent name", agent.fullName]]) {
    if (ld.includes(value)) problems.push(`JSON-LD has the ${label} "${value}"`);
  }
  expect(problems).toEqual([]);

  // The seeded agent listing too ("every agent listing").
  const { named } = await mock.fixtures();
  const seeded = await api.get<{ seller: { agencyName: string; reraNumber: string; reraState: string | null } }>(`/seo/listings/${named.liveRentAgentPublic.ref}`);
  await page.goto(`/properties/${named.liveRentAgentPublic.id}`);
  const seededLine = ["Agent", seeded.seller.agencyName, ["RERA", seeded.seller.reraState, seeded.seller.reraNumber].filter(Boolean).join(" ")].join(" · ");
  expect(await contactCardText(page), "the seeded agent listing's line").toContain(seededLine);
}));

test(...check("trust.rera.project-required", "UAT-223 an under-construction sale in Mumbai needs its project RERA id (400 project_rera_required); with one it is shown in the specs and the JSON-LD", async ({ page, api, request }) => {
  const owner = await createRunAccount(api, "OWNER", "rera-project");
  // An office, so the run listing joins no residential bucket: Mumbai has two homes for sale, and a third would lift
  // /buy/properties-in-mumbai over the indexing threshold while the SEO suite reads the sitemap (cached pages lag it).
  const mumbai = {
    propertyType: "OFFICE",
    listingType: "SALE",
    possessionStatus: "UNDER_CONSTRUCTION",
    price: 24500000,
    city: "Mumbai",
    localitySlug: "mumbai-bandra-west",
    state: "Maharashtra",
    latitude: 19.06,
    longitude: 72.836,
  };
  const refused = await api.fetch("POST", "/properties", {
    bearer: owner.token,
    data: { title: "E2E under-construction office without RERA", description: "An office floor in a tower still being built.", carpetAreaSqft: 820, ...mumbai },
  });
  expect(refused.status(), "no project RERA id").toBe(400);
  expect(JSON.stringify(await refused.json())).toMatch(/"field"\s*:\s*"reraId"[^}]*"code"\s*:\s*"project_rera_required"|"code"\s*:\s*"project_rera_required"[^}]*"field"\s*:\s*"reraId"/);

  const reraId = `P518000${digits(5)}`;
  const listing = await createRunListing(api, owner.token, "under-construction office with rera", { ...mumbai, bedrooms: null, bathrooms: null, reraId });
  await page.goto(listing.path);
  await dismissConsent(page);
  await expect(page.locator("main").getByText(reraId).first(), "the project RERA id in the specs").toBeVisible();
  const ld = jsonLdOf(await (await request.get(`${BASE_URL}${listing.path}`)).text());
  expect(ld, "the project RERA id in the JSON-LD").toContain(`"value":"${reraId}"`);
}));
