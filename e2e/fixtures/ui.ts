import type { Locator, Page } from "@playwright/test";

import { findPersonalData } from "../pii.mjs";
import type { Api } from "./api";
import { registerCleanup, runEmail } from "./run";

/**
 * Browser helpers the journeys share. They drive the website the way a person
 * does (labels, roles, visible text) so they survive the round-2 rewrites of
 * the same screens; setup that is not the behaviour under test goes through
 * the API instead (fixtures/api.ts).
 */

/** Closes the analytics consent banner if it is showing, so it cannot cover a control. */
export async function dismissConsent(page: Page): Promise<void> {
  const decline = page.getByRole("button", { name: /^(decline|reject( all)?|only necessary)$/i });
  if (await decline.first().isVisible().catch(() => false)) await decline.first().click();
}

/** Signs in through the email form on `/login` (with `?next=` when given) and waits to leave the page. */
export async function signInWithEmail(
  page: Page,
  email: string,
  password: string,
  next?: string,
): Promise<void> {
  await page.goto(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  await dismissConsent(page);
  await emailField(page).fill(email);
  await page.getByLabel(/^password$/i).fill(password);
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await page.waitForURL((url) => url.pathname !== "/login");
}

/**
 * The email input of a sign-in or sign-up form (labelled "Email" or "Email address").
 * By role, not label: the sign-in tab panel is also labelled "Email" by its tab.
 */
export function emailField(page: Page): Locator {
  return page.getByRole("textbox", { name: /^email( address)?$/i }).first();
}

/**
 * Picks an option in a select, whether native or a custom combobox, inside
 * `scope` (the page, or e.g. a dialog). Header controls are never matched.
 */
export async function chooseOption(page: Page, label: RegExp, option: RegExp, scope: Page | Locator = page): Promise<void> {
  const inScope = scope === page ? page.locator("main, [role=dialog]") : (scope as Locator);
  const field = inScope.getByRole("combobox", { name: label }).or(inScope.getByLabel(label)).first();
  if ((await field.evaluate((el) => el.tagName)) === "SELECT") {
    const value = await field.evaluate(
      (el, source) => [...(el as HTMLSelectElement).options].find((o) => new RegExp(source, "i").test(o.text))?.value ?? "",
      option.source,
    );
    await field.selectOption(value);
    return;
  }
  await field.click();
  await page.getByRole("option", { name: option }).first().click();
}

/** Phone numbers and email addresses in the rendered page: visible text, link targets and form values. */
export async function personalDataOnPage(page: Page): Promise<string[]> {
  const surface = await page.evaluate(() => {
    const parts = [document.body.innerText];
    for (const a of document.querySelectorAll("a[href]")) parts.push(a.getAttribute("href") ?? "");
    for (const el of document.querySelectorAll("input, textarea")) parts.push((el as HTMLInputElement).value);
    return parts.join("\n");
  });
  return findPersonalData(surface).map((f) => `${f.kind} "${f.value}"`);
}

/** True when the page scrolls sideways (UAT-080). */
export async function scrollsSideways(page: Page): Promise<{ scrollWidth: number; innerWidth: number } | null> {
  const size = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  return size.scrollWidth > size.innerWidth ? size : null;
}

/** Rupee amounts as cards print them: "₹38,000/mo", "₹1.2 Cr", "₹98 L", "₹1.5 L/mo". */
export function parseRupees(text: string): number | null {
  const m = /₹\s*([\d,]+(?:\.\d+)?)\s*(cr|crore|l|lakh|lac|k)?\b/i.exec(text);
  if (!m) return null;
  const value = Number(m[1].replace(/,/g, ""));
  const unit = (m[2] ?? "").toLowerCase();
  if (unit === "cr" || unit === "crore") return Math.round(value * 1e7);
  if (unit === "l" || unit === "lakh" || unit === "lac") return Math.round(value * 1e5);
  if (unit === "k") return Math.round(value * 1e3);
  return value;
}

/**
 * How promoted cards are marked (PL-4): `data-promoted-slot` (FE2-05/06, e.g. `search_top_1`), the
 * "Promoted homes" section, or the older `data-promoted`/`data-placement-id`; a card whose own leaf text is
 * exactly "Promoted" counts too.
 */
export const PROMOTED_MARKS = "[data-promoted], [data-promoted-slot], [data-placement-id], section[aria-label='Promoted homes']";
/** A listing card around a link. */
export const CARD = "article, li, [data-card], [data-slot='card']";

/** The ref at the end of a listing path (`/properties/{slug}-{ref}` or `/properties/{ref}`). */
export function refOf(href: string): string {
  const last = new URL(href, "http://x").pathname.split("/").filter(Boolean).pop() ?? "";
  return last.includes("-") ? last.slice(last.lastIndexOf("-") + 1) : last;
}

/** Organic listing cards in `main`, in page order (header, footer, nav and promoted cards excluded). */
export async function organicListingLinks(page: Page): Promise<Array<{ href: string; text: string }>> {
  return page.evaluate(({ marks, cardSelector }) => {
    const promoted = (a: Element) => {
      if (a.closest(marks)) return true;
      const card = a.closest(cardSelector) ?? a;
      if (card.querySelector("[data-promoted-chip]")) return true;
      return [...card.querySelectorAll("*")].some(
        (el) => el.children.length === 0 && /^\s*promoted\s*$/i.test(el.textContent ?? ""),
      );
    };
    const root = document.querySelector("main") ?? document.body;
    const seen = new Set<string>();
    const out: Array<{ href: string; text: string }> = [];
    for (const a of root.querySelectorAll<HTMLAnchorElement>("a[href*='/properties/']")) {
      if (a.closest("header, footer, nav") || promoted(a)) continue;
      const href = new URL(a.href).pathname;
      if (seen.has(href)) continue;
      seen.add(href);
      out.push({ href, text: (a.closest(cardSelector) ?? a).textContent?.replace(/\s+/g, " ").trim() ?? "" });
    }
    return out;
  }, { marks: PROMOTED_MARKS, cardSelector: CARD });
}

/** A fresh email account created through the API for this run, deleted by the global teardown. */
export async function createRunAccount(
  api: Api,
  role: "SEEKER" | "OWNER" | "AGENT",
  label = role.toLowerCase(),
): Promise<{ email: string; password: string; fullName: string; token: string }> {
  const email = runEmail(`${label}-${Math.random().toString(36).slice(2, 7)}`);
  const password = `e2e-${Math.random().toString(36).slice(2)}-pass`;
  const fullName = `E2E ${label}`;
  const body = await api.post<{ accessToken: string }>("/auth/register", { email, password, fullName, role });
  registerAccountCleanup(email, password);
  return { email, password, fullName, token: body.accessToken };
}

/** Deletes an account the run created (through the UI or the API) in the global teardown. */
export function registerAccountCleanup(email: string, password: string): void {
  registerCleanup({
    what: `account ${email}`,
    method: "DELETE",
    path: "/api/v1/auth/me",
    login: { email, password },
    body: { confirm: "DELETE", currentPassword: password },
  });
}
