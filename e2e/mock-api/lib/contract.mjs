// Contract mode (--contract <dir|bundle.json>): answers every API request from
// qa1's shared fixtures (round2/qa1, scripts/contract/fixtures/3.*.json, or one
// bundle from `run.py --export`), served unchanged. The fixture is picked with
// the rules of qa1's reference server (scripts/contract/fixture_server.py), so
// `run.py --base-url <mock> --fixture-refs --edge-key any --write` gives the
// same results against this mock as against the reference:
//
// 1. same method and path; when no fixture has the exact path, one whose path
//    differs only in id-like segments stands in for authorisation only;
// 2. auth: anonymous callers use fixtures without auth (else 401); signed-in
//    callers prefer fixtures their role satisfies (else open ones, else 403).
//    The role comes from the `fixture.<role>` token handed out at sign-in;
// 3. X-Nivas-Fixture: <id> forces a fixture; scenario fixtures only that way;
// 4. conditional headers must match when a fixture names them;
// 5. a signed token that does not verify picks the invalid_token fixture, unless the body fits no
//    request shape of the pool (shape before tokens, DEC-44);
// 6. every fixture query parameter must match, none of `absent` be sent, and
//    the most specific fixture wins;
// 7. the request body must fit the fixture's requestShape, then the fixture
//    sharing the most top-level values wins (ties: file order).
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { verifyToken } from "./util.mjs";

const ID_SEG = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-z]{8})$/;
const TOKEN = /v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g;
const TOKEN_FULL = /^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const COND = ["if-none-match", "if-modified-since"];
const PURPOSES = new Set(["promo", "unsub", "smscb", "leadverify"]);
const ROLE_OK = {
  U: new Set(["seeker", "owner", "agent", "admin", "user"]),
  S: new Set(["owner", "agent"]),
  owner: new Set(["owner", "agent"]),
  A: new Set(["admin"]),
  service: new Set(["service"]),
};
const REASONS = { 400: "Bad Request", 401: "Unauthorized", 403: "Forbidden", 404: "Not Found" };

// -- request shapes (the ten requestShape names qa1's fixtures use) ------------
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const str = ({ re, oneOf, max } = {}) => (v) => typeof v === "string" && (!re || re.test(v)) && (!oneOf || oneOf.includes(v)) && (max === undefined || v.length <= max);
const nullable = (check) => (v) => v === null || check(v);
const arr = (check, { min = 0, max = Infinity } = {}) => (v) => Array.isArray(v) && v.length >= min && v.length <= max && v.every(check);
const obj = (required = {}, { optional = {}, closed = false, forbid = [] } = {}) => (v) =>
  isObj(v) &&
  Object.entries(required).every(([k, check]) => k in v && check(v[k])) &&
  Object.entries(optional).every(([k, check]) => !(k in v) || check(v[k])) &&
  forbid.every((k) => !(k in v)) &&
  (!closed || Object.keys(v).every((k) => k in required || k in optional));
const uuid = str({ re: UUID_RE });
const token = str({ re: TOKEN_FULL, max: 512 });

const REQUEST_SHAPES = {
  InternalPromotedRequest: obj({ surfaces: arr((v) => v === "ALERT_EMAIL", { min: 1 }), criteria: obj(), excludeListingIds: arr(uuid), excludeOwnerId: nullable(uuid) }),
  PromotionEventsRequest: obj({
    pageViewId: str({ re: /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/ }),
    events: arr(obj({ token, type: str({ oneOf: ["IMPRESSION", "CLICK"] }) }, { closed: true }), { min: 1, max: 10 }),
  }, { closed: true }),
  PromotionClickRequest: obj({ token, userAgent: str(), secFetchUser: nullable(str()), method: str({ oneOf: ["GET", "HEAD"] }) }),
  ReportRequest: obj({ reason: str({ oneOf: ["ALREADY_GONE", "WRONG_PRICE", "WRONG_PHOTOS_OR_LOCATION", "AGENT_AS_OWNER", "FRAUD_ADVANCE_PAYMENT", "OFFENSIVE", "OTHER"] }) },
    { optional: { details: str({ max: 500 }), reporterId: uuid }, closed: true }),
  TakedownRequest: obj({ reasonCode: str({ oneOf: ["FRAUD", "MISLEADING", "DUPLICATE", "PROHIBITED_CONTENT", "AGENT_AS_OWNER", "LEGAL_REQUEST", "OTHER"] }), note: str() }, { closed: true }),
  CheckoutRequest: obj({ packageCode: str() }, { optional: { listingId: uuid, couponCode: nullable(str()), analytics: obj({ gaClientId: str() }) }, forbid: ["scope", "scopeKey", "amount"] }),
  ConfirmRequest: obj({ gatewayOrderId: str(), gatewayPaymentId: str(), signature: str({ re: /^[0-9a-f]{64}$/ }) }),
  MoveRequest: obj({ targetListingId: uuid }, { closed: true }),
  UnsubscribeRequest: obj({ token, scope: str({ oneOf: ["SEARCH", "ALL"] }) }, { closed: true }),
  OtpSendRequest: obj({
    purpose: str({ oneOf: ["SIGN_IN", "VERIFY_PHONE", "LEAD_CONTACT"] }), channel: str({ oneOf: ["SMS", "EMAIL", "WHATSAPP"] }),
    address: str(), code: str({ re: /^\d{6}$/ }), dedupeKey: str(),
  }, { closed: true }),
};
/** Unknown shape names accept any body (the reference would know them; none exist today). */
const fitsShape = (name, body) => (REQUEST_SHAPES[name] ? REQUEST_SHAPES[name](body) : true);

// -- loading -------------------------------------------------------------------
/** Fixture documents by file name, from a fixtures directory or an export bundle. */
export function loadContract(path) {
  let docs;
  if (statSync(path).isDirectory()) {
    docs = Object.fromEntries(readdirSync(path).filter((n) => /^3\..*\.json$/.test(n))
      .map((n) => [n, JSON.parse(readFileSync(join(path, n), "utf8"))]));
  } else {
    const bundle = JSON.parse(readFileSync(path, "utf8"));
    docs = bundle.files ?? { [path]: bundle };
  }
  const index = new Map();
  let count = 0;
  for (const name of Object.keys(docs).sort()) {
    for (const [id, fixture] of Object.entries(docs[name].fixtures ?? {})) {
      const key = `${fixture.request.method} ${fixture.request.path}`;
      if (!index.has(key)) index.set(key, []);
      index.get(key).push([id, fixture]);
      count += 1;
    }
  }
  if (count === 0) throw new Error(`no fixtures in ${path}`);
  return { index, count, files: Object.keys(docs).length };
}

// -- choosing --------------------------------------------------------------------
function deepEqual(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && deepEqual(a[k], b[k]));
}

const tokensIn = (...values) => values.flatMap((v) => JSON.stringify(v ?? null).match(TOKEN) ?? []);
function decodeToken(t) {
  const parts = t.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return null;
  try {
    return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    return null;
  }
}
const codeOf = (f) => (isObj(f.response.body) ? f.response.body.code : undefined);
const qstr = (v) => String(v);

function purposes(pool) {
  const out = new Set();
  for (const [, f] of pool) {
    if (f.response.status < 200 || f.response.status >= 300) continue;
    for (const t of tokensIn(f.request.query, f.request.body)) {
      const p = decodeToken(t);
      if (isObj(p) && p.u) out.add(p.u);
    }
  }
  return out;
}

function tokenOk(t, expected) {
  const payload = decodeToken(t);
  if (!isObj(payload) || !PURPOSES.has(payload.u)) return false;
  if (expected.size && !expected.has(payload.u)) return false;
  return verifyToken(payload.u, t) !== null;
}

function templateCandidates(index, method, path) {
  const segs = path.split("/");
  const out = [];
  for (const [key, cands] of index) {
    const [m, p] = [key.slice(0, key.indexOf(" ")), key.slice(key.indexOf(" ") + 1)];
    const ps = p.split("/");
    if (m !== method || ps.length !== segs.length) continue;
    if (ps.every((a, i) => a === segs[i] || (ID_SEG.test(a) && ID_SEG.test(segs[i])))) out.push(...cands);
  }
  return out;
}

function choose(cands, { query, headers, body, role, edgeKey }) {
  const forced = headers["x-nivas-fixture"];
  if (forced) {
    const hit = cands.find(([id]) => id === forced);
    return hit ? { fixture: hit[1] } : { status: 404, code: "not_found", detail: `no fixture ${forced} for this request` };
  }
  let pool = [...cands];

  const condOf = (f) => Object.fromEntries(Object.entries(f.request.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]).filter(([k]) => COND.includes(k)));
  const hasCond = COND.some((h) => h in headers);
  const matchedCond = pool.filter(([, f]) => Object.keys(condOf(f)).length && Object.entries(condOf(f)).every(([k, v]) => headers[k] === v));
  pool = hasCond && matchedCond.length ? matchedCond : pool.filter(([, f]) => !Object.keys(condOf(f)).length);

  const auths = new Set(pool.map(([, f]) => f.request.auth));
  if (auths.has("edge")) {
    const sent = headers["x-nivas-edge-key"];
    if (!sent || (edgeKey && sent !== edgeKey)) return { status: 401, code: "unauthenticated", detail: "The edge key is missing or wrong" };
  }
  const open = pool.filter(([, f]) => f.request.auth === undefined || f.request.auth === null || f.request.auth === "edge");
  if (role === null) {
    if (!open.length) return { status: 401, code: "unauthenticated", detail: "Authentication is required" };
    pool = open;
  } else {
    const allowed = pool.filter(([, f]) => ROLE_OK[f.request.auth]?.has(role));
    if (allowed.length) pool = allowed;
    else if (open.length) pool = open;
    else if (pool.length) return { status: 403, code: "forbidden", detail: "Not allowed for this account" };
  }

  const sent = tokensIn(query, body);
  if (sent.length) {
    const expected = purposes(pool);
    // The request's shape is checked before its tokens (DEC-44): a malformed batch (11 events) is
    // invalid_parameter even when it also carries a bad token.
    const shapes = pool.map(([, f]) => f.requestShape).filter(Boolean);
    const wellFormed = body === undefined || !shapes.length || shapes.some((name) => fitsShape(name, body));
    if (wellFormed && !sent.every((t) => tokenOk(t, expected))) {
      const bad = pool.find(([, f]) => codeOf(f) === "invalid_token");
      if (bad) return { fixture: bad[1] };
    } else {
      pool = pool.filter(([, f]) => codeOf(f) !== "invalid_token");
    }
  }
  pool = pool.filter(([, f]) => !f.scenario);

  const scored = [];
  for (const [id, f] of pool) {
    const fq = Object.fromEntries(Object.entries(f.request.query ?? {}).map(([k, v]) => [k, qstr(v)]));
    const ok = Object.entries(fq).every(([k, want]) => {
      const got = query[k];
      if (got === undefined) return false;
      return TOKEN_FULL.test(want) ? TOKEN_FULL.test(got) : got === want;
    });
    if (!ok || (f.request.absent ?? []).some((k) => k in query)) continue;
    scored.push([Object.keys(fq).length, id, f]);
  }
  if (!scored.length) return {};
  const best = Math.max(...scored.map((s) => s[0]));
  pool = scored.filter((s) => s[0] === best).map(([, id, f]) => [id, f]);

  if (body !== undefined) {
    pool = pool.filter(([, f]) => !f.requestShape || fitsShape(f.requestShape, body));
    if (!pool.length) return {};
    const overlap = (f) => {
      const want = f.request.body;
      if (isObj(want) && isObj(body)) return Object.entries(want).filter(([k, v]) => k in body && deepEqual(body[k], v)).length;
      return deepEqual(want ?? null, body) ? 1 : 0;
    };
    const top = Math.max(...pool.map(([, f]) => overlap(f)));
    pool = pool.filter(([, f]) => overlap(f) === top);
  }
  return { fixture: pool[0][1] };
}

const problemBody = (status, code, detail) =>
  ({ type: "about:blank", title: REASONS[status] ?? "Error", status, detail, code, timestamp: new Date().toISOString() });
const problemResult = (status, code, detail) =>
  ({ status, body: problemBody(status, code, detail), headers: { "Content-Type": "application/problem+json" } });

/**
 * The response for one request: `{status, headers, body}` where body is a
 * JSON value, a string, or undefined for no body.
 */
export function answerFromContract(contract, { method, path, searchParams, headers, rawBody, edgeKey }) {
  const query = {};
  for (const [k, v] of searchParams) query[k] = v;
  let body;
  if (rawBody && rawBody.length) {
    const text = rawBody.toString("utf8");
    try {
      body = JSON.parse(text) ?? undefined;
    } catch {
      body = text;
    }
  }
  if (path.startsWith("/internal/")) return problemResult(404, "not_found", "No such endpoint");
  const auth = headers.authorization ?? "";
  let role = null;
  if (auth) {
    const t = auth.includes(" ") ? auth.slice(auth.indexOf(" ") + 1) : auth;
    role = t.startsWith("fixture.") ? t.slice("fixture.".length) : "user";
  }
  const exact = contract.index.get(`${method} ${path}`) ?? [];
  const cands = exact.length ? exact : templateCandidates(contract.index, method, path);
  if (!cands.length) return problemResult(404, "not_found", "No such endpoint");
  const c = choose(cands, { query, headers, body, role, edgeKey });
  if (c.status) return problemResult(c.status, c.code, c.detail);
  if (!c.fixture || (!exact.length && ![401, 403].includes(c.fixture.response.status))) return problemResult(404, "not_found", "Nothing matches this request");
  const response = c.fixture.response;
  let out = response.body;
  if (method === "POST" && path === "/api/v1/auth/login" && response.status === 200 && isObj(body)) {
    const local = String(body.email ?? "").split("@")[0].toLowerCase();
    const r = ["seeker", "owner", "agent", "admin"].find((x) => local.startsWith(x)) ?? "user";
    out = { ...out, accessToken: `fixture.${r}` };
  }
  const outHeaders = { ...(response.headers ?? {}) };
  if (out !== undefined && out !== null && typeof out !== "string" && !Object.keys(outHeaders).some((k) => k.toLowerCase() === "content-type")) {
    outHeaders["Content-Type"] = "application/json";
  }
  return { status: response.status, headers: outHeaders, body: out === null ? undefined : out };
}
