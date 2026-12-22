# Website end-to-end and SEO checks

Playwright (`@playwright/test` pinned to **1.63.0**, the version of the preinstalled Chromium in
`/opt/pw-browsers`; the config sets `PLAYWRIGHT_BROWSERS_PATH` when it is unset). Never run
`playwright install`.

```sh
npm run mock-api -- --port 9110                     # the mock API (or use the shared one on :9110)
NEXT_PUBLIC_SITE_URL=https://nivas.example NIVAS_ENV=production \
  NEXT_PUBLIC_API_BASE_URL=http://localhost:9110 NIVAS_INTERNAL_API_BASE_URL=http://localhost:9110 \
  npx next build
NIVAS_ENV=production NIVAS_INTERNAL_API_BASE_URL=http://localhost:9110 \
  NIVAS_LEGAL_NAME="Nivas Test Homes Private Limited" NIVAS_LEGAL_REGISTERED_OFFICE="1 Test Road, Bengaluru 560001" \
  NIVAS_LEGAL_GRIEVANCE_OFFICER="Test Officer" NIVAS_LEGAL_GRIEVANCE_OFFICER_DESIGNATION="Grievance Officer" \
  NIVAS_LEGAL_GRIEVANCE_OFFICER_PHONE="+91 80 0000 0000" NIVAS_MAIL_DOMAIN=nivas.in \
  NIVAS_LEGAL_APPROVED_ON=$(date -u +%F) \
  npx next start -p 3110    # production exits 1 without the seven legal values (DEC-112 a, DEC-09); these are test values

npm run e2e                 # every project
npm run e2e:seo             # SEO checks: raw HTTP (no redirects followed) and JavaScript off
npm run e2e:journeys        # everything else, desktop and mobile (smoke, journeys, placements, account, seeker, trust, money)
npm run e2e -- --list       # what would run (no servers needed)
npm run e2e:pending         # checks still waiting on a ticket; `-- FE1-04` for one ticket
E2E_START_SERVERS=1 npm run e2e   # start the mock and `next start` (on an existing build) first
npm run e2e:legal-start     # a production start without each legal value exits 1 (on an existing build)
```

For a gate run, run `npm run e2e:seo` and then `npm run e2e:journeys` (as CI does), on a fresh build and a
freshly started mock. The journeys publish and delete run listings; the SEO suite compares cached landings and
sitemaps (which may lag 5 and 15 minutes) with the live API, so it must not run alongside them or right after
another run on the same mock. `npm run e2e` runs everything at once, which suits a quick look, not a gate.

## Environment

| Variable | Default | Meaning |
|---|---|---|
| `E2E_BASE_URL` | `http://localhost:3110` | the website under test |
| `E2E_API_URL` | `http://localhost:9110` | the API the website was built with (origin only); `http://localhost:8080` for the shared stack |
| `E2E_SITE_URL` | `https://nivas.example` | the build's `NEXT_PUBLIC_SITE_URL` (DEC-03): canonicals, sitemaps and JSON-LD must use it |
| `E2E_NIVAS_ENV` | `production` | the `NIVAS_ENV` the website runs with. `production`: indexable pages and the production robots.txt are expected. Anything else: `Disallow: /` and `X-Robots-Tag: noindex` everywhere |
| `E2E_STRICT` | unset | `1` (release candidate): pending checks fail like any other |
| `E2E_PAID_PLANS` | unset | `true` when the build has `NEXT_PUBLIC_PAID_PLANS` on |
| `NIVAS_LEGAL_*`, `NIVAS_MAIL_DOMAIN` | the e2e test values above | the legal details the website runs with (DEC-112 a): `seo.legal.*` expects them on /grievance and the mailboxes at the mail domain, and the PII scan allows the Grievance Officer's phone on /grievance only. The mail domain is `nivas.in`: production refuses reserved domains such as `nivas.example`. `NIVAS_LEGAL_APPROVED_ON` is today: `seo.legal.approved` expects no draft notice |
| `E2E_REVALIDATE_KEY` | unset | the website's runtime `NIVAS_REVALIDATE_KEY` (DEC-111). Set: the global setup calls `POST /api/internal/revalidate` so `/` leaves the build shell within seconds, and `seo.revalidate.closed` also checks the right key (200 by POST, 404 by every other method). Unset: the long home wait below, and only the 404s are checked |
| `E2E_HOME_WARMUP_SECONDS` | `330` | how long the global setup waits for `/` to leave the build shell (DEC-46 i) when the warm-up is not used or not taken; `0` skips the wait |
| `E2E_WORKERS` | `2` | parallel workers (the shared stack rate-limits per IP) |
| `E2E_SEO_MIN_LISTINGS` | `3` | the build's `NIVAS_SEO_MIN_LISTINGS` (DEC-09): below it a locality or landing page is `noindex` |
| `E2E_GONE_REFS` | from the mock | comma list of closed listing refs (expect 410) when the API is not the mock |
| `E2E_NOT_FOUND_REFS` | from the mock | comma list of draft or pending refs (expect 404) when the API is not the mock |
| `E2E_CITY_ALIAS` | mock: `bangalore=bengaluru` | `old=new` city slug pair that must 301/308 |
| `E2E_RENAMED_LOCALITY` | mock: `bengaluru/koramangala-6th-block=koramangala` | `city/old=new` locality slug pair that must 301/308 |
| `E2E_DEMO_PASSWORD` | `demo-password-1234` | password of the demo accounts when the API is a real gateway |
| `E2E_BROWSER_CHANNEL` | unset | `chrome` drives the installed Google Chrome instead of the bundled Chromium (CI: the GitHub runner has Chrome but no Playwright browsers) |
| `E2E_RESULTS_DIR` | `e2e/.results` | where reports, `results.json`, `pending-summary.json` and failure screenshots go |
| `E2E_RUN_ID` | generated | tags the run's test data (`e2e+<run id>-…@nivas.test`, `E2E <run id> …`); set one to rerun the teardown of a crashed run |

## CI (QA2-E)

`.github/workflows/e2e.yml` runs on pull requests and on main: `npm ci`, the mock's self-tests, one
`next build` with `NEXT_PUBLIC_SITE_URL=https://nivas.example`, `NIVAS_ENV=production`, the mock as API and
`NEXT_PUBLIC_PAID_PLANS` unset, then the mock and `next start` in the background, `npm run e2e:no-checkout`
(the client bundle and the CSP name no payment gateway: UAT-178), `npm run e2e:legal-start` (a production
start without any of the seven legal values exits 1 naming it: DEC-112 a, DEC-09), `npm run e2e:seo`, and the smoke,
journey and placement suites on desktop and 390 px. Reports and server logs are uploaded when a step
fails. The job is `continue-on-error` until FE1-04, FE1-06 and FE1-07 merge; then drop that line and make
it a required check. A manual run (`workflow_dispatch`) can set `strict` to fail on pending checks too.

## Layout

| Path | What |
|---|---|
| `playwright.config.ts` | projects `seo` (JavaScript off, no retries), `desktop` (1280×800), `mobile` (390×664 touch, T-14; runs tests tagged `@mobile` or `@mobile-only`) |
| `fixtures/test.ts` | the suites' `test` and `check()`; fixtures `api`, `mock`, `scenario`, `dataLayer`, `pageErrors`, `runId`, `crawler`, `manifest` |
| `fixtures/api.ts` | API helpers (sign-in as a fixture account, JSON calls) and the mock's controls |
| `fixtures/datalayer.ts` | records every `gtag()` call from the first script on, for analytics assertions |
| `fixtures/run.ts` | run id, run-tagged emails and titles, the cleanup registry the global teardown replays |
| `pii.mjs` | the one phone/email rule for every privacy check (anchored so ids never match) |
| `pending.json` | checks waiting on an open ticket, finding or filed defect, with owner and priority (DEC-75; rules in `scripts/pending-rules.mjs`) |
| `seo/*.spec.ts` | the SEO suite (QA2-C): raw HTML with JavaScript off, status codes, redirects, sitemaps, JSON-LD; `api-live.spec.ts` checks the home ETag/304 and search field codes against whatever API `E2E_API_URL` names (the real stack after the RC redeploy); `revalidate.spec.ts` checks the DEC-111 warm-up route answers 404 to anyone without its key; `legal.spec.ts` checks the DEC-112 legal details and mailboxes, and that no page is left a draft |
| `seo/lib/crawler.ts` | fetches without following redirects and parses each page once in a JavaScript-off Chromium |
| `seo/lib/manifest.ts` | the URLs to crawl, built from the API (cities, localities, landings, one listing of each kind, gone refs) |
| `seo/lib/rules.ts` | the shared expectations: canonical form, robots, JSON-LD schemas, price spellings, personal data |
| `fixtures/ui.ts` | browser helpers for journeys: sign in through the form, consent banner, organic listing links, run accounts with teardown |
| `journeys/*.spec.ts` | journeys (QA2-D): seeker, contact, auth, owner, signed-in, billing on desktop; `mobile.spec.ts` at 390 px; `hostile-tiles.spec.ts` (W2-GATE-4/5) |
| `placements/*.spec.ts` | promoted placements (QA2-I): labels, events, the spotlight and CLS, boosts (eligibility, move on close), the paid-plans release gate |
| `account/*.spec.ts`, `seeker/*.spec.ts` | account settings, email links and dataLayer privacy, profile and phone change, sign out of all devices, Web Vitals events with and without consent (QA2-K); seeker features (QA2-J): similar homes, owner-only, empty states, unsubscribe, the mobile sticky bar and its actions, get alerts, no-results help, share, not-yet city; "Near me" with location allowed, refused and unavailable; the search box's suggestions and recent searches |
| `trust/*.spec.ts`, `money/*.spec.ts` | trust and money (QA2-K): the report dialog, its keyboard use, repeat and rate limit, auto-hide; admin access, takedown and restore, and restore or dismiss refused with the failed publish checks listed; private and public addresses (with an API that slips one, `seo=leak-address`); agent and project RERA; contact details refused at publish (description, photo caption with "Remove this photo's caption") and the seller's own duplicate refused form-level; enquiries only and conquest opt-out (UAT-240); paid plans off; a boost paused while its listing is held for review and the held days credited (DEC-96) |
| `fixtures/layout-shift.ts` | layout shifts and CLS by Web Vitals session windows (spotlight, sticky bar) |
| `fixtures/hostile.ts` | hostile seller free text for the privacy-gate checks: unique markers, redaction-bypass spellings, a leak finder, run listings |
| `mock-api/` | the mock API (QA2-B, QA2-H; its own README) |

## Writing a check

```ts
import { check, expect, test } from "../fixtures/test";

test(...check("seo.canonical.listing", "UAT-104 listing pages are self-canonical", async ({ request }) => {
  const problems: string[] = [];
  // … one entry per offending URL …
  expect(problems).toEqual([]);
}));
```

- The id (`seo.canonical.listing`) is stable; the title carries the UAT id it proves.
- Assert with plain `expect`: a check collects every offending URL into one list and asserts it is empty, so
  one failure message names them all. No `expect.soft`.
- A check only gets the fixtures it destructures, as with `test()`.

## Pending checks (DEC-32, DEC-75)

A check waiting on an open item is listed in `pending.json`. Each line names the item, its owner lane and a
priority: `{"ticket": "W2-QA2-FE2-6", "owner": "fe2", "priority": "P1", "note": "…"}`. The item is an open
ticket (`FE1-19`), a review finding (`W1-FE1-1`) or a defect qa2 filed in `requests/qa2-to-<lane>.md`
(`W2-QA2-FE2-6`). `npm run e2e:pending -- --check` rejects a line without them, and a line whose check id
does not exist. CI runs that before the suites.

A pending check still runs every time. When it fails it reports **PENDING** with its first failure line instead
of failing the run; its title says `(pending W2-QA2-FE2-6)` and it carries the `@pending` tag. When it passes in
every project it ran in, it reports **FIXED** and the run fails until its line is deleted. After every run the
pending reporter prints both lists (id, project, priority, owner, the item and the first failure line) and writes
`.results/pending-summary.json`. `E2E_STRICT=1` turns pending checks into ordinary ones (release candidate).

A regression against the target branch is never a pending line. A check that still fails after its fix merged
gets a new defect id. `npm run e2e:no-checkout` uses the same file (id `ci.no-checkout`).

## Test data

Accounts created by a run are `e2e+<runId>-<role>@nivas.test`; listing titles start `E2E <runId>`. Whatever a
test creates is registered with the request that removes it (`registerCleanup`), and the global teardown
replays them; anything it cannot remove fails the run. Tests that flip mock scenarios use the `scenario`
fixture, which clears its switches after the test.

Journeys never change the shared demo accounts: anything that writes (sign-ups, posting a listing, the
shortlist, a password reset) uses a run account from `createRunAccount()`, deleted by the teardown (which also
closes its listings). The anonymous enquiry journey leaves one run-tagged lead per run on a fixture listing
(enquiries cannot be deleted through the API; test-strategy §2.4 allows one per run).

The website caches the listing resolver's answers in-process (live 60 s, gone or missing 300 s, fe1's
`src/proxy.ts`). A check that closes a listing (`mock.patchListing`) and then expects a 410 must either use a
listing the website has not resolved yet in this server's lifetime or allow for that delay; the SEO suite
only uses listings that are already closed in the fixtures.
