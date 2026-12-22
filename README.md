# Nivas Web

The front end for [Nivas](https://github.com/vanshgupta1301/nivas) — a property
search platform whose interesting parts are all in the backend. This exists to
make them visible.

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind 4 · shadcn/ui

## Running it

The backend must be running first — see the `nivas` repo. It is a set of
services (identity, listing, search, lead, engagement, monetization,
notification, analytics) behind a gateway, and the site talks only to the
gateway on http://localhost:8080. For everything in containers, from the
`nivas` checkout:

```bash
docker compose -f infra/docker-compose.yml --profile apps up -d --build
```

Then:

```bash
cp .env.example .env.local   # NEXT_PUBLIC_API_BASE_URL=http://localhost:8080 (the gateway)
npm install
npm run dev
```

Then open http://localhost:3000. The gateway's CORS allow-list includes
`http://localhost:3000` by default (`NIVAS_ALLOWED_ORIGINS` on the gateway).

## What each screen demonstrates

| Screen | What it exercises |
| --- | --- |
| `/search` | Faceted Elasticsearch search — city and locality, budget, bedrooms (Studio included), furnishing, area and amenities, each with facet counts; geo radius, distance sort, and a market price band once rent or buy is chosen. A saved search is named after its filters by default |
| `/` | Recently listed, trending today, a tile per city (each opening its city home page), and the visitor's recently viewed trail — which works signed out, keyed by the viewer id below |
| `/city/[city]` | A city's home page. When an Audience Maximizer is live, one advertiser's listing takes over the top of the page and the paid rails give way to a short organic rail; otherwise paid city-home boosts appear as a rail labelled Promoted, above trending and recent homes. Paid sections report `view_promotion` and `select_promotion` |
| `/properties/[id]` | Cache-aside detail payload, plus a view counted in Redis and de-duplicated per viewer; save to shortlist. A signed-in visitor who has already enquired sees when; an owner sees links to manage the listing instead of the enquiry form |
| Enquiry form | Anonymous lead capture with an `Idempotency-Key`, and a visible 429 when the hourly limit trips |
| `/login` | Email and password, or a one-time code to a mobile number (which signs up a new number) |
| `/dashboard` | The listing state machine — only transitions the backend permits are offered. Expiry dates, refresh (once a day), repost of expired listings, close with a reason, the plan's live-listing quota, and a 30-day performance card from seller analytics. Paged, 20 at a time |
| Listing editor | Draft → review → live, where going live is refused server-side until the listing is complete or when the plan is full; the backend's field errors are shown beside each field. If publishing fails the draft is kept and the next save updates it rather than creating another. Beside it: the quality score out of 100 and the tips worth the most points |
| `/dashboard/leads` | The owner's enquiry CRM: status (offering only the moves the backend allows), private notes, follow-up reminders (and which are due), call and WhatsApp links, response-time stats, and a CSV export |
| `/dashboard/plans` | Current plan and usage, the package catalogue, and checkout — which says beforehand whether a pack extends or replaces the current plan, how many boost slots are left in the listing's city, and creates an order that grants nothing until the payment provider's webhook confirms it |
| `/dashboard/orders` | Order history; an unpaid order is watched until the webhook lands; a paid one has a GST invoice |
| `/notifications` | The in-app inbox (also a bell with an unread count in the header) |
| `/shortlist` | Saved homes, including ones since sold or rented, shown as such, and the enquiries you have sent |
| `/saved-searches` | Stored criteria with watermarked alerting and a live count of unseen matches |

## Things worth knowing

**The URL is the search.** `/search` keeps every filter in the query string
rather than in component state, so a search can be copied, bookmarked and shared,
and the back button steps through refinements. `lib/search-params.ts` owns that
translation and validates enum values on the way in — a hand-edited URL is
untrusted input.

That is also why `/search` and `/dashboard/leads` are rendered per request
(`await connection()` in their `page.tsx`) rather than prerendered. Next 16.2
stores a prerendered page in its client route cache under the bare pathname,
with the URL it was first opened at as the canonical URL, so every later
navigation to the same pathname with another query string resolved back to
that first URL: after opening a search link, no filter could change it.

**Every request carries a viewer id.** `lib/api/client.ts` sends
`X-Viewer-Id`, a random UUID kept in `localStorage` (`nivas.viewerId`). The
backend uses it to tell anonymous visitors apart for view counting and the
recently viewed trail; before it, two people behind the same network and
browser shared one trail. It identifies a browser, not a person, and is
cleared with site data.

**An expired session says so once.** When a refresh fails, the site signs out,
shows one "session expired" toast (a protected page then sends the user to
sign in); the requests
that failed with it stay quiet instead of each adding an error toast. Public
reads (a listing, sending an enquiry, the recently viewed trail) are replayed
signed out instead of failing.

**Facet counts drive the filter panel.** Options with no matches are hidden
(unless already selected — otherwise unticking your own filter becomes
impossible), and each shows how many results it would leave. Those numbers come
from the aggregations the API returns alongside results, not from a second request.

**One idempotency key per form, not per click.** The enquiry form generates its
key on first submit and reuses it. That is what makes a double-submit safe: both
requests carry the same key, the backend's partial unique index rejects the
second, and the original lead comes back. A key regenerated per click would
defeat the entire mechanism.

**Refresh is shared.** Access tokens live 15 minutes, so a 401 mid-session is
routine. `lib/api/client.ts` refreshes once and replays the request — and
de-duplicates concurrent refreshes, because the backend *rotates* refresh tokens.
Four parallel requests on an expired token would otherwise fire four refreshes,
of which one succeeds and three present an already-revoked token, logging the
user out on nothing more than a page load.

**`loading` is derived, not stored.** `useAsync` compares what has settled
against what was asked for. Stale data stays on screen during a reload, so the
results grid does not collapse to a skeleton on every filter tweak, and
out-of-order responses are discarded rather than rendered.

**Nothing says "paid" until the backend does.** Checkout only creates an order.
The order becomes PAID when the provider's signed webhook reaches the backend,
never because the browser said so, so the site shows the order as awaiting
payment and polls it. There is no payment widget here: with the backend's mock
gateway, a payment is completed by sending the backend a signed webhook (its
`scripts/demo-billing.py` does exactly that).

**Authenticated downloads go through fetch.** The lead export needs the bearer
token, which a plain link cannot send, so it is fetched as a blob and handed to
the browser under the file name the server chose (the gateway exposes
`Content-Disposition`); if the header is missing, the name is rebuilt in the
backend's own format.

## Analytics

Google Analytics 4, off unless `NEXT_PUBLIC_GA_MEASUREMENT_ID` is set (see
`.env.example`), so development and preview traffic never reaches production.

- **One catalogue.** Every event and its params are typed in
  `src/lib/analytics/events.ts`; `track()` accepts nothing else. Names are
  GA4-native snake_case, and GA4's recommended names are used where they exist
  (`login`, `sign_up`, `search`, `select_item`, `view_item`, `add_to_wishlist`,
  `generate_lead`, `begin_checkout`, `purchase`), so GA's built-in reports work.
- **GA's limits are enforced before sending** (`limits.ts`): 40-character
  names, 100-character values, 25 params. GA truncates silently; this way what
  is sent is what arrives.
- **One `page_view` per route** from `PageViewTracker` in the root layout, with
  GA's automatic page view off, which in a client-routed app would only see the
  first load.
- **Identity:** the account id becomes GA's `user_id` and the role a user
  property; email and phone are never sent. Signing out clears both.
- **Consent Mode v2:** everything starts denied, so GA runs cookieless until
  the visitor allows analytics cookies in the banner. Ad storage stays denied.
- **Purchases:** a payment completes by webhook on the server, so the browser
  never sees it happen. Checkout remembers the order and the order page reports
  `purchase` the first time it sees that order paid: once, and only for orders
  this browser started. Sending `purchase` from the monetization service via the
  Measurement Protocol would also catch buyers who close the tab.
- **Debugging:** `NEXT_PUBLIC_ANALYTICS_DEBUG=true` logs each event to the
  console and marks hits for GA's DebugView.

| Area | Events |
| --- | --- |
| Identity and account | `login`, `sign_up` (method: email or phone_otp), `otp_requested`, `otp_failed`, `otp_verified` (purpose), `logout`, `profile_updated` (section), `password_changed`, `account_deleted` |
| Finding a home | `search` (`has_search_term`, never the words typed), `filter_applied` (filter_name, filter_value), `select_item`, `view_item`, `view_item_list`, `add_to_wishlist`, `remove_from_wishlist`, `saved_search_created`, `alert_unsubscribed`, `empty_state_action`, `not_found_view` |
| Contacting | `generate_lead` (cta_location, phone_verified), `contact_reveal`, `report_listing` (reason code only), `safety_link_clicked` |
| Selling | `post_listing_start` (source: dashboard_zero, header, post_property_page), `post_listing_submitted`, `photo_upload_completed`, `photo_upload_failed`, `publish_check_blocked`, `publish_check_warned`, `listing_status_changed`, `listing_refreshed`, `lead_status_changed`, `leads_exported` |
| Paying | `begin_checkout`, `purchase`, `payment_failed`, `payment_retry`, `billing_details_saved`, `boost_moved`, `placement_report_viewed`, `placement_report_exported` |
| Paid placements | `view_promotion`, `select_promotion` (promotion_id is the slot sold) |
| Pages | `page_view` (page_type, landing_template), `web_vitals`, `share`, `faq_expanded`, `notification_opened` |

### Launch analytics

What the team watches in the first weeks (F-35, F-36). The GA configuration
below is done by hand in the GA property; this repository only sends the events.

**Conversions.** Mark these as key events in GA (the list is
`CONVERSION_EVENTS` in `src/lib/analytics/events.ts`): `generate_lead`,
`contact_reveal`, `sign_up`, `listing_published` and `purchase`.
`listing_published` is sent by the listing service, never by the web, and the
monetization service also sends `purchase` through the Measurement Protocol
(when `NIVAS_GA_MP_ENABLED` is on), de-duplicated with the browser's on the
order id.

**Launch dashboard**, weekly, filtered by city. The north star is **verified
leads per launch city per week**: `generate_lead` plus `contact_reveal`. The
cards:

| Card | Built from |
| --- | --- |
| Verified leads per city per week (north star) | `generate_lead` + `contact_reveal`, by `city` |
| Organic sessions by template | sessions with medium `organic`, by `page_type` |
| Search → listing click-through | `select_item` ÷ `view_item_list` and `search`, by `item_list_name` |
| Listing → lead or reveal rate | (`generate_lead` + `contact_reveal`) ÷ `view_item`, by `page_type` and `city` |
| Supply funnel | `post_listing_start` (by `source`) → `post_listing_submitted` → `listing_published` |
| Seller response time | from the leads service (lead status timestamps); not a GA event |
| Revenue | `purchase` value, by `item_category` |
| Placement click-through | `select_promotion` ÷ `view_promotion`, by `promotion_id` and `creative_slot` |

**Web Vitals.** `web_vitals` carries `metric_name` (LCP, INP, CLS, FCP,
TTFB), `value`, `rating`, `page_type`, `metric_id` and `navigation_type`, and
only path templates, never query strings. Build an exploration of the 75th
percentile of `value` per `metric_name` and `page_type`, and a custom insight
(alert) for any template whose p75 over the last 7 days is above **LCP 2.5 s,
INP 200 ms or CLS 0.1**.

**What never goes to GA.** No phone number, email, name, street address or
anything a person typed, in any param. `src/lib/analytics/pii.ts` drops params
named for personal data and values that look like a phone number or an email
before a hit leaves the browser, and `catalogue.test.ts` fails the build if the
catalogue declares a personal or free-text param or if any `track()` call
names an event the catalogue doesn't have.

## Known limitations

These are deliberate, not oversights:

- **Tokens live in `localStorage`.** The API is a separate origin and
  authenticates with a bearer header, so there is no cookie to use. The tradeoff
  is real — an XSS becomes token theft. Production should put the API behind the
  same origin and move the refresh token to an `httpOnly` cookie.
- **No image uploads.** The listing editor takes URLs. Object storage and signed
  uploads are a whole subsystem, and a half-built one would be worse than none.
- **Route guards are UX, not security.** `RequireAuth` redirects instead of
  showing a screen of 401s. Every protected endpoint is enforced by the API.
- **No map view.** Geo search works — radius, bounding box, distance sort — but
  results render as a list. A real map needs a tile provider and an API key.
- **Not every backend feature has a screen.** Per-listing analytics, listing
  comparison, locality reviews, similar listings and the search assistant
  exist in the API but are not shown here yet.
- **Plain `<img>`, not `next/image`.** Cover URLs come from arbitrary hosts;
  configuring `remotePatterns` for a demo dataset costs more than the
  optimisation is worth.

## Layout

```
src/
├── app/
│   ├── page.tsx                      landing: recently listed, trending, cities, recently viewed
│   ├── search/                       faceted search
│   ├── properties/[id]/              detail, enquiry, save to shortlist
│   ├── login/  register/             auth (password or phone code)
│   ├── saved-searches/               stored criteria + alerts
│   ├── shortlist/                    saved homes, sent enquiries
│   ├── notifications/                in-app inbox
│   └── dashboard/
│       ├── page.tsx                  my listings, lifecycle actions, performance
│       ├── listings/new/  [id]/      create; edit with status and quality
│       ├── leads/                    enquiry CRM
│       ├── plans/                    plan, packages, checkout
│       └── orders/  [id]/            orders and invoices
├── components/                       app components + shadcn/ui
│   ├── listing/                      lifecycle actions, close dialog, quality
│   ├── leads/                        notes, follow-ups, stats
│   ├── search/                       filter panel, save-search dialog
│   ├── dashboard/                    performance card
│   └── notifications/                bell + list
└── lib/
    ├── api/                          types, fetch client, endpoints
    ├── auth-context.tsx              session state
    ├── listing-lifecycle.ts          which status moves to offer
    ├── lead-status.ts                which enquiry status moves to offer
    ├── listing-field-errors.ts       the backend's field errors, per field
    ├── checkout-notice.ts            what a pack does to the plan; slots left
    ├── download.ts                   saving an authenticated file
    ├── search-params.ts              URL ↔ criteria
    └── use-async.ts                  fetch state
```

## Deploy warm-up (DEC-111)

`next build` prerenders `/` as a shell without API reads (DEC-46 i). Right
after `next start` on a new deploy, mark `/` and every city home stale so the
next visitor and crawler get real content instead of the shell:

```bash
curl -fsS -X POST "$SITE/api/internal/revalidate" \
  -H "X-Nivas-Revalidate-Key: $NIVAS_REVALIDATE_KEY"
# {"revalidated":["/","/city/bengaluru",...]}
```

- `NIVAS_REVALIDATE_KEY` (runtime, server only, at least 32 characters, e.g.
  `openssl rand -hex 32`). Unset or shorter: the route answers 404 to everyone.
  A wrong or missing key, and any other method, also get 404, so the route
  can't be probed. Keep it out of `NEXT_PUBLIC_*`.
- The answer is `Cache-Control: no-store` and `X-Robots-Tag: noindex`; `/api/`
  is disallowed in robots.txt and in no sitemap.
- The pages render on their next request, so request `/` once afterwards and
  check it no longer serves the shell (the deploy verify does this).

## Legal entity and mailboxes (DEC-112 a, OPS-9)

The grievance, contact, terms, privacy and refunds pages, and the account
page's data request line, name the company that runs Nivas and its mailboxes.
Every legal page also shows a DRAFT notice until counsel has approved its text.
All of it is runtime config, read by the server on each request, so filling it
in needs a restart, not a rebuild:

| Variable | What it is | Example |
| --- | --- | --- |
| `NIVAS_LEGAL_NAME` | Registered company name | `Nivas Homes Private Limited` |
| `NIVAS_LEGAL_REGISTERED_OFFICE` | Registered office address, city, PIN code | `12 MG Road, Bengaluru 560001` |
| `NIVAS_LEGAL_GRIEVANCE_OFFICER` | Name of the Grievance Officer (IT Rules 2021) | `A. Name` |
| `NIVAS_LEGAL_GRIEVANCE_OFFICER_DESIGNATION` | The Grievance Officer's designation | `Grievance Officer` |
| `NIVAS_LEGAL_GRIEVANCE_OFFICER_PHONE` | The Grievance Officer's phone, 8 to 15 digits | `+91 80 1234 5678` |
| `NIVAS_MAIL_DOMAIN` | Domain of `support@`, `grievance@` and `privacy@` | `nivas.in` |
| `NIVAS_LEGAL_APPROVED_ON` | Date counsel approved the legal texts, `YYYY-MM-DD` | `2026-12-31` |

- `NIVAS_MAIL_DOMAIN` is a bare domain: no scheme, port, path, `@` or `www.`.
  The mailboxes are never built from the site URL.
- With `NIVAS_ENV=production`, `next start` refuses to start (exit code 1, one
  log line naming the variables, never their values) while any of the seven is
  unset, still a bracketed placeholder such as `[Registered company name]`, or,
  for the mail domain and the phone, malformed. A reserved mail domain
  (`.example`, `.test`, `.invalid`, `.localhost`, `.local`, `example.com/.net/.org`,
  including `nivas.example`) is refused in production too: no mail reaches it.
  So is an approval date that is not a real date, is in the future (India time)
  or is older than the newest legal text.
  `next build` doesn't need them.
- **Set `NIVAS_ENV=production` for both `next build` and `next start` (OPS-10).**
  Indexability (robots.txt, `X-Robots-Tag`) is fixed at build from the build's
  `NIVAS_ENV`, which is inlined as `NIVAS_BUILD_ENV`; the legal check above reads
  `NIVAS_ENV` at start. A production build started without
  `NIVAS_ENV=production` refuses to start (exit code 1), so it can never serve
  indexable pages with the legal check off.
- Outside production an unset value shows its bracketed placeholder (the mail
  domain falls back to the reserved `nivas.example`).
- **Changing a legal text**: move its `updated` date in
  `src/lib/legal/documents.ts` too. A page shows the DRAFT notice unless the
  approval date is on or after its `updated` date (DEC-09), and production won't
  start with that build until counsel approves the new text and
  `NIVAS_LEGAL_APPROVED_ON` is moved.
- Set them for `next start`, not as `NEXT_PUBLIC_*`: the browser never reads them.

## Checks

```bash
npm test && npm run typecheck && npm run lint && npm run build
```

Tests cover the pure logic that is actually easy to get wrong: URL ↔ criteria
round-tripping (including rejecting tampered enum values and out-of-range
numbers), price formatting across the lakh/crore boundaries, exact money from
paise, the listing state machine as mirrored from the backend, expiry wording,
the CSV filename and download helper, password limits in bytes, and refusing
off-site links. Rendering tests
are deliberately absent — they would need a DOM and would mostly end up testing
shadcn.
