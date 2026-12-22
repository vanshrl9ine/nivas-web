import type { Page } from "@playwright/test";

import { check, expect, test } from "../fixtures/test";
import { dismissConsent } from "../fixtures/ui";

/**
 * "Near me" on search: it searches around the person's own position or not at
 * all. Without a position the search stays as it is and one message says what
 * to do instead.
 */

const SEARCH = "/search?listingType=RENT&city=Hyderabad";
const NO_LOCATION = /couldn't get your location.*allow location.*pick a city or locality/i;

async function clickNearMe(page: Page) {
  await page.goto(SEARCH);
  await dismissConsent(page);
  await page.getByRole("button", { name: /near me/i }).click();
}

async function expectUnchanged(page: Page) {
  await expect(page.getByText(NO_LOCATION)).toHaveCount(1);
  expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe(SEARCH);
}

test(...check("seeker.near-me.denied", "Near me with location refused keeps the search and says to allow location or pick a city or locality", async ({ page }) => {
  // No permission granted: the browser refuses.
  await clickNearMe(page);
  await expectUnchanged(page);
}, { tag: "@mobile" }));

test(...check("seeker.near-me.unavailable", "Near me in a browser without geolocation keeps the search and shows the same message", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, "geolocation", { value: undefined }));
  await clickNearMe(page);
  await expectUnchanged(page);
}));

test(...check("seeker.near-me.granted", "Near me with location allowed searches around that position, nearest first", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 17.448, longitude: 78.391 });
  await clickNearMe(page);
  await expect(page).toHaveURL(/[?&]lat=17\.448(&|$)/);
  const params = new URL(page.url()).searchParams;
  expect(params.get("lon")).toBe("78.391");
  expect(params.get("sort")).toBe("DISTANCE");
  expect(params.get("city"), "the rest of the search is kept").toBe("Hyderabad");
  await expect(page.getByText(NO_LOCATION)).toHaveCount(0);
}));
