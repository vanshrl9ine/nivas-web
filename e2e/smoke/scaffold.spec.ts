import { API_URL, BASE_URL } from "../env";
import { check, expect, test } from "../fixtures/test";

/**
 * The scaffold's own checks (QA2-A): the targets answer, the fixtures work, the
 * mobile project has the T-14 viewport. Cheap, and they make a broken harness
 * obvious before a hundred feature checks fail for the wrong reason.
 */

test(...check("scaffold.targets", "QA2-A the website and the API answer", async ({ request, api }) => {
  const home = await request.get(`${BASE_URL}/`, { maxRedirects: 0 });
  expect(home.status(), `GET ${BASE_URL}/`).toBe(200);
  const cities = await api.fetch("GET", "/places/cities");
  expect(cities.status(), `GET ${API_URL}/api/v1/places/cities`).toBeLessThan(500);
}));

test(...check(
  "scaffold.datalayer",
  "QA2-A the dataLayer recorder sees the page_view the site sends",
  async ({ page, dataLayer, pageErrors }) => {
    await page.goto("/");
    const views = await dataLayer.waitFor("page_view");
    expect(views[0].params.page_path ?? views[0].params.page_location, "page_view names the page").toBeTruthy();
    expect(pageErrors.map((e) => e.message)).toEqual([]);
  },
));

test(...check(
  "scaffold.mobile-viewport",
  "QA2-A the mobile project is 390×664 with touch",
  async ({ page }) => {
    await page.goto("/");
    const size = await page.evaluate(() => ({
      width: window.innerWidth,
      height: window.innerHeight,
      touch: navigator.maxTouchPoints > 0,
    }));
    expect(size).toEqual({ width: 390, height: 664, touch: true });
  },
  { tag: "@mobile-only" },
));

test(...check("scaffold.mock-detected", "QA2-A the API helper knows whether it talks to the mock", async ({ api, mock }) => {
  if (await api.isMock()) {
    const fixtures = await mock.fixtures();
    expect(Object.keys(fixtures.named).length, "named fixtures").toBeGreaterThan(5);
    expect(await api.token("owner")).toBe("mock-access.owner");
  } else {
    await expect(mock.fixtures()).rejects.toThrow(/not the mock API/);
  }
}));
