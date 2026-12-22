# Nivas mock API

The backlog §3 contracts (§3.1 to §3.17) served from fixtures, so the website
can be built, rendered and tested without the backend. Plain Node (20+), no
dependencies. Every response carries `X-Robots-Tag: noindex`; errors are
`application/problem+json` with a stable `code`. CORS is open (the browser
client calls the API directly).

```sh
node e2e/mock-api/server.mjs --port 9110          # shared port for the team
NEXT_PUBLIC_API_BASE_URL=http://localhost:9110 npx next build && npx next start -p 3110
node --test "e2e/mock-api/test/*.test.mjs"        # the mock's own tests (each file starts a private mock)
```

Options: `--port` (0 = free port), `--host` (default `127.0.0.1`: the `/__`
controls can reset the shared state and read reset tokens, so the mock is not
reachable from other hosts unless you pass `--host 0.0.0.0`, e.g. in a CI
container that serves other containers), `--edge-key` (expected
`X-Nivas-Edge-Key`, default `NIVAS_INTERNAL_API_KEY`), `--fixtures file.json`, `--contract <dir|bundle>`,
`--public-origin`, `--scenario key=value` (repeatable), `--production`,
`--order-ttl-seconds`, `--quiet`. From a test, `startMockApi({ port: 0 })` in
`server.mjs` returns `{ url, port, state, close }`.

## Fixtures

`GET /__fixtures` lists everything below with ids, slugs and paths.

| Case | Ref |
|---|---|
| §3.2 example (3 BHK house for sale, Koramangala, PRIVATE address) | `k7m2x9qa` |
| Live rent, owner, PRIVATE address | `b1r2k0a1` |
| Title containing `</script><script>` | `b1r2k0a2` |
| Agent listing, PUBLIC address, RERA | `b1r2k0a3` |
| ENQUIRY_ONLY, opted out of the similar rail | `b1r2k0a6` |
| Project with RERA id (villa) | `b1w5f1a3` |
| Office / shop / plot / studio | `b1n0ff1a` / `b1n5h0p1` / `b1w5f1a1` / `b1w5f1a2` |
| No locality | `b1c00a01` |
| Thin locality (Hebbal, one listing) | `b1h3bba1` |
| GONE 410: RENTED / SOLD / EXPIRED / takedown | `g0ne0001` / `g0ne0002` / `g0ne0003` / `g0ne0004` |
| NOT_FOUND 404: draft / pending review | `dr4ft001` / `pend0001` |
| Takeover city (Mumbai hero) | `m1b4ndr1`, hero `m1b4ndr2` |

Places: active cities bengaluru, chennai, delhi, gurugram, hyderabad, jaipur
(no listings), mumbai, noida, pune; kochi is inactive (404). Aliases answer
MOVED: bangalore, gurgaon, bombay, madras, new-delhi. Renamed localities:
`bengaluru/koramangala-6th-block` and `mumbai/bandra`. Unknown places 404.

Accounts (password `demo-password-1234`, every OTP `123456`; send
`Authorization: Bearer mock-access.<key>` to skip signing in): `seeker`,
`seeker-unverified`, `owner`, `owner2`, `agent`, `admin`, `phone-only`,
`new-owner`. `POST /auth/logout-all` ("Sign out of all devices") revokes every
refresh token of that user, as the real API does (`RefreshTokenStore.revokeAll`):
later tokens read `mock-access.<key>~g<n>`, and older refresh tokens answer 401
on `/auth/refresh`. Access tokens already issued keep working, as the API's
stateless 15-minute JWTs do until they expire; append `~expired` to any access
token to stand in for that expiry (it answers 401, and the web then refreshes).
Only ever call it for an account the run created.

Images are served at `/__img/<ref>/<n>.jpg` and `/__img/<ref>/og.jpg`
(1200x630). Media uploads PUT to `/__upload/<id>` on the mock itself.

Billing: orders for `owner` in every state (PAID, PENDING, FAILED, EXPIRED,
CANCELLED, REFUNDED), live placements on every surface (one SEARCH_TOP
placement is on the RENTED `g0ne0001` and must never be served), coupon
`WELCOME10`, gateway key `rzp_test_localonly`. `GET /__checkout.js` is a
stand-in for the gateway checkout script: it defines `window.Razorpay` and
shows Pay / Decline / Close buttons (`data-testid="test-gateway-pay"`, `-decline`,
`-close`). Point `NEXT_PUBLIC_RAZORPAY_CHECKOUT_URL` at it.

These follow qa1's fixtures at eca4c08:
- `POST /api/v1/payments/webhook` checks the hex HMAC-SHA256 of the raw body, keyed with the dev webhook secret
  `dev-only-razorpay-webhook-secret-change-me`, in `X-Razorpay-Signature` (or `X-Nivas-Signature`).
  - A good `payment.captured` pays its order, once per `X-Razorpay-Event-Id`.
  - A bad signature is 401 `invalid_signature`, recorded as `webhook-rejected` with hashes only.
  - A body over 64 KiB is 413 `payload_too_large`.
  - More than 30 bad signatures a minute from one address is 429 `rate_limited` with `Retry-After: 60`. The `webhook`
    scenario (`too-large` | `flood`) forces the last two.
- `POST /api/v1/checkout`: the same `Idempotency-Key` with the same purchase answers the first order again; with
  another purchase it is 409 `idempotency_key_reused`. A key that is not 1–128 visible ASCII characters is 400.
- `POST /api/v1/admin/billing/jobs/order-expiry/run` (admin) is 202 `{job: "order-expiry", expired: n}`.
- The SEO listing ETag is listing-service's `W/"{ref}-v{version}-p{placesVersion}-s{sellerProfileVersion}"`. The
  seller part changes when the seller's profile does.
- `POST /api/v1/analytics/promotion-events` checks the batch shape before its tokens: 11 events, one of them forged,
  is 400 `invalid_parameter`. Contract mode picks fixtures the same way.

## Test controls

| Route | What |
|---|---|
| `POST /__scenario` `{"key": "value"}` | Switch behaviour; `"ok"` or `null` clears a key. `GET` shows, `DELETE` clears all. |
| `POST /__reset` | Fixtures and scenarios back to the start state. |
| `GET /__recorded?kind=…&since=…` | Recorded events: `request` (edge key as trusted/wrong/absent, never its value), `promotion-event`, `promotion-click`, `view`, `lead`, `reveal`, `otp`, `password-reset` and `email-verify` (with the token), `checkout`, `upload-put`, `unsubscribe`, `saved-search`, `preferences`, `job`, … `kind=counts` gives the per-placement daily counters. `DELETE` clears. |
| `GET /__tokens?purpose=promo|unsub|smscb` | Signed tokens for tests (`listing`, `surface`, `channel`, `savedSearchId`, `category`, `user` as an account key or id, `expired=1`). |
| `PATCH /__listings/<ref>` | Change a fixture (status, price, viewCount, contactPreference, …). Also the free text a backend without the contact-in-text check keeps: title, description, reraId, addressLine, and `captions` (one per photo). `{"status": "PENDING_REVIEW"}` is a review hold and pauses the listing's boosts (DEC-96); `heldSince` (`YYYY-MM-DD`) backdates the pause. |
| `PATCH /__placements/<id>` | `{"startsOn": "YYYY-MM-DD"}`: a boost bought days ago, so a backdated hold has booked days to credit. |
| `PATCH /__users/<key or id>` | Set an account's fullName, sellerType, agencyName, agentReraNumber or agentReraState with no checks (a hostile seller name; W2-GATE-1). 404 when unknown. |
| `POST /__checkout/sign|fail|capture` | What the stub checkout calls: a valid signature, a declined payment, a captured order. |

Scenario switches. Any route group (listed at `GET /__fixtures`, e.g.
`similar`, `seo`, `search`, `promoted`, `beacon`, `leads`, `checkout`) accepts
`slow` (2 s), `slow:<ms>`, `timeout` (10 s), `500`, `503`, `slow-then-500`
(UAT-192) and `down` (connection reset). Scope a value to matching requests
with `@`: `{"seo": "500@b1r2k0a1"}`. Special values:

- `promoted`: `empty`, `failopen` (empty, `max-age=10`); `shuffle`: `off`
- `sms`: `unavailable`; `whatsapp`: `on`; `leadOtp`: `required`
- `reveal`: `unavailable`, `rate-limited`; `reports`, `views`, `auth`, `suggest`: `rate-limited`
- `media`: `disabled`, `quota`, `reject`, `slow-processing`
- `paidPlans`: `off`; `gateway`: `mock`; `surfacesLive`: comma list, `all` or `default`
- `sitemap`: `small-shards`; `buckets`: `paged`
- `seo`: `leak-address` makes `GET /api/v1/seo/listings/{ref}` carry a private
  listing's `addressLine` and exact coordinates, as a regressed API would, so a
  test can check the page still publishes neither (F-27). Scope it to one ref.
- `legacyWeb`: `on` serves the two shapes the pre-round-2 web reads and §3
  changes: `owner {id, fullName}` (phone and email null) on
  `GET /api/v1/properties/{id}`, and `/me/enquiries` as a page with
  `propertyId`/`propertyTitle`. Off by default (contract shapes)

## Contract mode (qa1's fixtures)

`--contract <dir|bundle.json>` answers every API request (not `/__`) from
qa1's shared fixtures, served unchanged: the `scripts/contract/fixtures`
directory of qa1's branch, or one bundle from `run.py --export`. The fixture is
chosen with the rules of qa1's reference server (`fixture_server.py`; see
`lib/contract.mjs`). This is how QA1-B and QA1-H's checks are run against the
mock:

```sh
node e2e/mock-api/server.mjs --port 9132 --contract <qa1 checkout>/scripts/contract/fixtures
python3 <qa1 checkout>/scripts/contract/run.py --base-url http://127.0.0.1:9132 --fixture-refs --edge-key any --write
```

Start it without `--edge-key` (any non-empty key is then accepted) or with the
same value the checks send. The default mode (this mock's own stateful data)
also passes those checks without `--fixture-refs` (use `--gone-ref g0ne0001`).

Signed tokens (`promo`, `unsub`, `smscb`, `leadverify`) use the backend's
secret variables when set (`NIVAS_PROMOTION_TOKEN_SECRET`, …), else the
nivas-commons development defaults (DEC-21), so tokens from qa1's checks or a
backend dev stack verify here. `POST /api/v1/analytics/promotion-clicks` is
edge-only, as at the gateway: 401 without `X-Nivas-Edge-Key`.

## The backend's final API changes (72eb323, DEC-96, DEC-99, DEC-100)

What the mock mirrors from be1/be2 at `72eb323` (fe2-to-qa2 "mock follow-ups"):

- The owner routes (`/properties/{id}/manage`, `PUT /properties/{id}`, `/status`, …) answer **403 `forbidden`**
  for someone else's listing, as `PropertyService.requireCanManage` does (the web's "That isn't your listing",
  PM-SELLER-13); an unknown id is still 404 `listing_not_found`.

- **Publish checks** (`PublishChecks`): contact details are refused per field
  (`title`, `description`, `images[i].caption`), each with the message "Contact
  details can't go in the description. Seekers reach you through Nivas.";
  then `duplicate_own_listing` on field **`listing`** ("You already have this
  home live."): another ACTIVE listing of the same seller with the same
  locality, listing and property type, bedrooms (or area, without bedrooms) and
  a price within ±5 %. They run on what goes live: a create (the mock lists it
  at once), an edit of a live listing (a refused edit changes nothing) and the
  status change to ACTIVE, which is 409 `conflict` for a taken-down or held
  listing. A draft, held or taken-down listing may be edited freely.
- **Restore and dismiss** re-run the checks: 409 `publish_check_failed` with
  `errors[]`, and nothing changes (the reports stay open). A restore answers
  `{id, ref, status}` with the status the listing had before the takedown (a
  sold home comes back as SOLD, without the checks). Restore of a listing
  that was neither taken down nor held is 409 `conflict`; restore dismisses
  the open reports; dismissing a held listing's reports puts it back live.
- **Review holds** (DEC-96, DEC-100 a): a hold (three verified reports, or the
  control above) pauses live placements with days left: status stays LIVE,
  `placements[].pausedFrom` is set (always sent, null otherwise). Back live,
  each is credited `REVIEW_HOLD` for the held days [pausedFrom, today) within
  its period; a same-day restore credits nothing. A close, takedown, admin
  cancel or owner end releases (`releasedOn`, `releaseReason` LISTING_CLOSED,
  ADMIN_CANCELLED, OWNER_ENDED) and credits from the first held day.
- **Credit notes** have the backend's `CreditNote` shape: `id, number
  (NIVCN/2026-27/000001), placementId, invoiceNumber, reason, daysUnused,
  daysBooked, currency, amount, totalPaise, taxablePaise, cgstPaise, sgstPaise,
  igstPaise, issuedAt`, `amount` in rupees (`totalPaise / 100`, be2 79c4126,
  W3-QA2-BE2-1 fixed), on the order read and a boost's end response.
- **Admin placement cancel** needs `{"reason": "…"}` (1–500 characters): no
  body is 400 `malformed_body`, `{}` or blank is 400 `validation_failed` on
  `reason`. Recorded as `placement-cancel` with the reason.
- **Retry**: a FAILED order retried becomes CANCELLED with `failureReason:
  "retried"`; the new order has `retryOf`; a second retry of the same order is
  409 `order_not_retryable`. A retry the checkout refuses changes nothing.
- **GA's client id**: `analytics.gaClientId` on `POST /checkout` and `POST
  /properties` is kept only when it has GA's shape (`digits.digits`) and is
  recorded on `checkout` and `listing_created` (null when absent), so a test
  can check none is sent without consent. Over 64 characters on a listing is
  400. A retry carries the first order's id.
- Boost move and end of a placement that is not LIVE are 409
  `placement_not_active`.
- RC fixes (DEC-108 c, e): a search 400 about one parameter carries
  `errors[{field, code: "invalid_parameter", message}]` (an unknown
  `furnishing` value included), and `/api/v1/home` and `/api/v1/home/{city}`
  send a strong ETag (`"home-…"`, the content without impression tokens,
  turning over every 6 h) and Last-Modified; `If-None-Match`, or
  `If-Modified-Since` alone, answers 304 with the same Cache-Control.

## Canned responses

`--fixtures file.json` answers exact requests before the routes:

```json
{ "GET /api/v1/seo/listings/k7m2x9qa": { "status": 200, "headers": {}, "body": {} } }
```

Keys are `METHOD path?query` (exact) or `METHOD path` (any query).
